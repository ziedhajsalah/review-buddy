/**
 * Antigravity desktop review provider (`agy acp --stdio`).
 *
 * Uses the user's locally installed `agy` CLI and existing Google / Workspace /
 * Enterprise login over the Agent Client Protocol (ACP), serving the three
 * shared review tools (`get_pr_diff`, `read_file`, `submit_review`) over a
 * hardened ephemeral loopback Streamable HTTP MCP server.
 *
 * Security / Isolation Gate (fail-closed):
 * ACP `session/request_permission` only gates tool calls that actually ask for
 * permission. In `agy 1.6.7`, `agy acp` defaults to `auto` mode (auto-approving
 * workspace edits, outside-workspace file reads, and sandboxed/safe commands),
 * inherits user `settings.json` allow rules and global `mcp_config.json` servers,
 * and offers no flag or mode that disables built-in tools or forces every tool
 * call through `session/request_permission`. Before sending ANY PR data
 * (`session/prompt`), this provider requires explicit ACP confirmation that
 * built-in tools cannot run silently; if unconfirmed, it fails closed with a
 * `"provider"` error.
 */
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { AcpRpcError, AcpStdioClient } from "../acp-client.ts";
import { AntigravityCli, type AntigravityCliDeps } from "../antigravity-cli.ts";
import { MCP_SERVER_NAME, startLoopbackMcpServer } from "../mcp-http-server.ts";
import type {
  AgentCheckResult,
  AgentProvider,
  Binary,
  ProviderResult,
  ProviderRun,
} from "../provider.ts";
import {
  type AcpInitializeResult,
  type AcpPermissionParams,
  type AcpSessionNewResult,
  AcpWritingWatcher,
  approvePermission,
  asRecord,
  assessSessionIsolation,
  checkInitializeVersion,
  classifyAntigravityError,
  extractMessageChunk,
  extractSessionModel,
  extractUpdateModel,
  findIsolatedMode,
  isAllowedReviewToolPermission,
  parseClientInfo,
  rejectPermission,
  supportsHttpMcp,
  supportsSystemPromptAppend,
} from "./antigravity-protocol.ts";

export type {
  AcpInitializeResult,
  AcpPermissionOption,
  AcpPermissionParams,
  AcpSessionNewResult,
  IsolationAssessment,
} from "./antigravity-protocol.ts";
export {
  assessSessionIsolation,
  classifyAntigravityError,
  isAllowedReviewToolPermission,
  supportsHttpMcp,
  supportsSystemPromptAppend,
} from "./antigravity-protocol.ts";

const ACP_ARGS = ["acp", "--stdio", "--include-default-customizations=false", "--sandbox"];
const CHECK_PROMPT = "Reply with exactly the word: pong";

export interface AntigravityCheckResult extends AgentCheckResult {
  agyPath?: string;
  agyVersion?: string;
}

export class AntigravityProvider extends AntigravityCli implements AgentProvider {
  readonly id = "antigravity" as const;
  readonly name = "Antigravity";
  readonly installUrl = "https://antigravity.google/docs/getting-started?tab=cli";
  readonly binaryName = "agy";
  readonly windowsFilter = { name: this.name, extensions: ["exe"] as ["exe"] };

  constructor(
    deps: AntigravityCliDeps,
    private readonly clientApp: string,
    private readonly options: { checkTimeoutMs?: number } = {},
  ) {
    super(deps);
  }

  async runCheck(binary: Binary): Promise<AntigravityCheckResult> {
    const started = Date.now();
    const result: AntigravityCheckResult = { ok: false, durationMs: 0, agyPath: binary.path };
    const abortController = new AbortController();
    const timer = setTimeout(() => abortController.abort(), this.options.checkTimeoutMs ?? 120_000);
    const workDir = mkdtempSync(join(tmpdir(), "rb-agy-check-"));
    const chunks: string[] = [];
    let sessionId: string | undefined;

    const client = new AcpStdioClient({
      binaryPath: binary.path,
      args: ACP_ARGS,
      cwd: workDir,
      onNotification: (method, params) => {
        if (method !== "session/update") return;
        const update = asRecord(params.update);
        if (!update) return;
        const text = extractMessageChunk(update);
        if (text) chunks.push(text);
        const model = extractUpdateModel(update);
        if (model) result.model = model;
      },
      onRequest: (method, params) => {
        // Zero tools are permitted during the 1-turn pong check.
        if (method === "session/request_permission") {
          return rejectPermission(params as AcpPermissionParams);
        }
        throw new AcpRpcError(`Method not supported: ${method}`, -32601);
      },
    });

    try {
      const init = await client.request<AcpInitializeResult>(
        "initialize",
        {
          protocolVersion: 1,
          clientCapabilities: {},
          clientInfo: parseClientInfo(this.clientApp),
        },
        abortController.signal,
      );
      const versionCheck = checkInitializeVersion(init, this.minVersion);
      if (versionCheck.version) result.agyVersion = versionCheck.version;
      if (versionCheck.error) {
        result.error = versionCheck.error;
        return finishCheck(result, started);
      }

      const session = await client.request<AcpSessionNewResult>(
        "session/new",
        { cwd: workDir, mcpServers: [] },
        abortController.signal,
      );
      sessionId = session.sessionId;
      const model = extractSessionModel(session);
      if (model) result.model = model;

      await client.request(
        "session/prompt",
        {
          sessionId,
          prompt: [{ type: "text", text: CHECK_PROMPT }],
        },
        abortController.signal,
      );

      const answer = chunks.join("").trim();
      result.answer = answer;
      result.ok = /\bpong\b/i.test(answer);
      if (!result.ok) result.error = answer ? "unexpected answer" : "no result";
    } catch (e) {
      if (abortController.signal.aborted) {
        result.error = "timed out";
      } else {
        result.error = classifyAntigravityError(e, client.stderr()).message;
      }
    } finally {
      clearTimeout(timer);
      if (sessionId) client.notify("session/cancel", { sessionId });
      await client.close();
      rmSync(workDir, { recursive: true, force: true });
    }
    return finishCheck(result, started);
  }

  async runReview(run: ProviderRun): Promise<ProviderResult> {
    const { abortController, onProgress } = run;
    abortController.signal.throwIfAborted();

    const allowedTools = new Set(run.tools.map((tool) => tool.name));
    const writing = new AcpWritingWatcher(onProgress);
    let workDir: string | undefined;
    let mcp: Awaited<ReturnType<typeof startLoopbackMcpServer>> | undefined;
    let sessionId: string | undefined;
    let client: AcpStdioClient | undefined;
    const onAbort = () => {
      if (sessionId && client) client.notify("session/cancel", { sessionId });
    };
    abortController.signal.addEventListener("abort", onAbort, { once: true });

    const result: ProviderResult = {};
    try {
      workDir = mkdtempSync(join(tmpdir(), "rb-agy-review-"));
      mcp = await startLoopbackMcpServer(run.tools, {
        serverVersion: parseClientInfo(this.clientApp).version,
        deferToolCalls: true,
      });
      client = new AcpStdioClient({
        binaryPath: run.binary.path,
        args: ACP_ARGS,
        cwd: workDir,
        onNotification: (method, params) => {
          if (method !== "session/update") return;
          const update = asRecord(params.update);
          if (!update) return;
          const model = extractUpdateModel(update);
          if (model) run.onModel(model);
          writing.handleUpdate(update);
        },
        onRequest: (method, params) => {
          if (method === "session/request_permission") {
            const req = params as AcpPermissionParams;
            return isAllowedReviewToolPermission(req, allowedTools)
              ? approvePermission(req)
              : rejectPermission(req);
          }
          throw new AcpRpcError(`Method not supported: ${method}`, -32601);
        },
      });

      const init = await client.request<AcpInitializeResult>(
        "initialize",
        {
          protocolVersion: 1,
          clientCapabilities: {},
          clientInfo: parseClientInfo(this.clientApp),
        },
        abortController.signal,
      );

      const versionCheck = checkInitializeVersion(init, this.minVersion);
      if (versionCheck.error) {
        return { errorKind: "provider", error: versionCheck.error };
      }

      if (!supportsHttpMcp(init)) {
        return {
          errorKind: "provider",
          error:
            "Antigravity ACP server does not advertise HTTP MCP support (`mcpCapabilities.http`). " +
            "Update `agy` and try again.",
        };
      }

      const supportsSystemPrompt = supportsSystemPromptAppend(init);
      const sessionParams: Record<string, unknown> = {
        cwd: workDir,
        mcpServers: [
          {
            type: "http",
            name: MCP_SERVER_NAME,
            url: mcp.url,
            headers: [{ name: "Authorization", value: `Bearer ${mcp.token}` }],
          },
        ],
      };
      if (supportsSystemPrompt) {
        sessionParams._meta = {
          antigravity: {
            systemPrompt: { append: run.systemPrompt },
          },
        };
      }

      const session = await client.request<AcpSessionNewResult>(
        "session/new",
        sessionParams,
        abortController.signal,
      );
      sessionId = session.sessionId;

      const model = extractSessionModel(session);
      if (model) run.onModel(model);

      // Try activating an isolated mode if the ACP server advertises one.
      let effectiveSession = session;
      const isolatedMode = findIsolatedMode(session);
      if (isolatedMode && session.modes?.currentModeId !== isolatedMode) {
        await client.request(
          "session/set_mode",
          { sessionId, modeId: isolatedMode },
          abortController.signal,
        );
        effectiveSession = {
          ...session,
          modes: { ...session.modes, currentModeId: isolatedMode },
        };
      }

      // Mandatory fail-closed isolation gate BEFORE sending any PR data.
      const isolation = assessSessionIsolation(init, effectiveSession);
      if (!isolation.ok) {
        return {
          errorKind: "provider",
          error:
            isolation.reason ??
            "Antigravity cannot confirm enforceable 3-tool isolation for this session; refused to send PR data.",
        };
      }

      abortController.signal.throwIfAborted();
      mcp.enableToolCalls();

      const promptText = supportsSystemPrompt
        ? run.prompt
        : `${run.systemPrompt}\n\n---\n\n${run.prompt}`;

      const promptResult = await client.request<Record<string, unknown>>(
        "session/prompt",
        {
          sessionId,
          prompt: [{ type: "text", text: promptText }],
        },
        abortController.signal,
      );

      if (typeof promptResult?.error === "string" && promptResult.error) {
        const classified = classifyAntigravityError(new Error(promptResult.error), client.stderr());
        result.error = classified.message;
        result.errorKind = classified.kind;
      } else if (
        typeof promptResult?.stopReason === "string" &&
        promptResult.stopReason !== "end_turn"
      ) {
        result.error = `Antigravity stopped before finishing (${promptResult.stopReason}).`;
        result.errorKind = "agent";
      }
    } catch (e) {
      if (abortController.signal.aborted) throw e;
      const classified = classifyAntigravityError(e, client?.stderr() ?? "");
      result.error = classified.message;
      result.errorKind = classified.kind;
    } finally {
      abortController.signal.removeEventListener("abort", onAbort);
      if (sessionId && client) client.notify("session/cancel", { sessionId });
      await Promise.allSettled([client?.close(), mcp?.close()]);
      if (workDir) rmSync(workDir, { recursive: true, force: true });
    }

    return result;
  }
}

function finishCheck(result: AntigravityCheckResult, started: number): AntigravityCheckResult {
  result.durationMs = Date.now() - started;
  return result;
}
