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
import { AcpProcessError, AcpRpcError, AcpStdioClient } from "../acp-client.ts";
import {
  AntigravityCli,
  type AntigravityCliDeps,
  parseAntigravityVersion,
} from "../antigravity-cli.ts";
import { compareVersions } from "../claude-code.ts";
import { MCP_SERVER_NAME, startLoopbackMcpServer } from "../mcp-http-server.ts";
import type {
  AgentCheckResult,
  AgentProvider,
  Binary,
  ProviderResult,
  ProviderRun,
} from "../provider.ts";
import type { ReviewProgress } from "../review-tools.ts";
import { chapterTitles } from "./claude.ts";

const ACP_ARGS = ["acp", "--stdio", "--include-default-customizations=false", "--sandbox"];
const CHECK_PROMPT = "Reply with exactly the word: pong";
const ISOLATED_MODES = new Set(["mcp-only", "isolated-mcp", "strict-mcp-only"]);

export interface AcpInitializeResult {
  protocolVersion?: number;
  agentInfo?: { name?: string; version?: string };
  agentCapabilities?: {
    mcpCapabilities?: { http?: boolean };
    mcp_capabilities?: { http?: boolean };
    _meta?: { antigravity?: Record<string, unknown> };
  };
}

export interface AcpSessionNewResult {
  sessionId: string;
  modes?: {
    currentModeId?: string;
    availableModes?: Array<{ id: string; name?: string }>;
  };
  models?: {
    currentModelId?: string;
    availableModels?: Array<{ modelId?: string; id?: string; name?: string }>;
  };
  configOptions?: Array<{
    id: string;
    currentValue?: string;
    options?: Array<{ value?: string; id?: string }>;
  }>;
  _meta?: { antigravity?: Record<string, unknown> };
}

export interface AcpPermissionOption {
  optionId: string;
  kind?: string;
  name?: string;
}

export interface AcpPermissionParams {
  sessionId?: string;
  toolCall?: {
    toolCallId?: string;
    title?: string;
    name?: string;
    kind?: string;
    rawInput?: unknown;
    _meta?: Record<string, unknown>;
  };
  options?: AcpPermissionOption[];
}

export interface AntigravityCheckResult extends AgentCheckResult {
  agyPath?: string;
  agyVersion?: string;
}

export interface IsolationAssessment {
  ok: boolean;
  mechanism?: string;
  reason?: string;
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
      const versionCheck = checkInitializeVersion(init, this.deps.minVersion);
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

      const versionCheck = checkInitializeVersion(init, this.deps.minVersion);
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

function parseClientInfo(clientApp: string): { name: string; version: string } {
  const [name, version] = clientApp.split("/");
  return { name: name || "review-buddy-desktop", version: version || "0.0.0" };
}

function checkInitializeVersion(
  init: AcpInitializeResult,
  minVersion: string,
): { version?: string; error?: string } {
  const raw = init.agentInfo?.version;
  if (typeof raw !== "string" || !raw.trim()) return {};
  const parsed = parseAntigravityVersion(raw);
  if (!parsed) return { version: raw.trim() };
  if (compareVersions(parsed, minVersion) < 0) {
    return {
      version: parsed,
      error:
        `Antigravity ACP server ${parsed} is too old for this app (needs ${minVersion} or newer). ` +
        "Run `agy update`, then try again.",
    };
  }
  return { version: parsed };
}

export function supportsHttpMcp(init: AcpInitializeResult): boolean {
  const caps = init.agentCapabilities;
  return caps?.mcpCapabilities?.http === true || caps?.mcp_capabilities?.http === true;
}

export function supportsSystemPromptAppend(init: AcpInitializeResult): boolean {
  const sp = init.agentCapabilities?._meta?.antigravity?.systemPrompt;
  if (sp === true) return true;
  return isRecord(sp) && sp.append === true;
}

function findIsolatedMode(session: AcpSessionNewResult): string | undefined {
  const available = session.modes?.availableModes ?? [];
  return available.find((m) => ISOLATED_MODES.has(m.id))?.id;
}

/**
 * Verifies that the ACP server explicitly confirms enforceable 3-tool isolation
 * for this session (built-in tools disabled, or every non-MCP tool gated behind
 * `session/request_permission` without ambient user allowlists/MCP servers).
 *
 * A temporary `cwd`, `--sandbox`, or standard ACP modes (`auto`, `default`,
 * `accept-edits`, `plan`) do NOT prove isolation and MUST fail closed.
 */
export function assessSessionIsolation(
  init: AcpInitializeResult,
  session: AcpSessionNewResult,
): IsolationAssessment {
  const initMeta = asRecord(init.agentCapabilities?._meta?.antigravity);
  const sessionMeta = asRecord(session._meta?.antigravity);
  const currentMode = session.modes?.currentModeId;

  if (currentMode && ISOLATED_MODES.has(currentMode)) {
    return { ok: true, mechanism: `mode:${currentMode}` };
  }

  if (
    sessionMeta?.builtinToolsDisabled === true ||
    (initMeta?.builtinToolsDisabled === true && sessionMeta?.builtinToolsDisabled !== false)
  ) {
    return { ok: true, mechanism: "builtinToolsDisabled" };
  }

  if (
    sessionMeta?.toolIsolation === "mcp-only" ||
    sessionMeta?.toolIsolation === true ||
    (initMeta?.toolIsolation === "mcp-only" && sessionMeta?.toolIsolation !== false)
  ) {
    return { ok: true, mechanism: "toolIsolation" };
  }

  if (
    sessionMeta?.requirePermissionForAllTools === true ||
    (initMeta?.requirePermissionForAllTools === true &&
      sessionMeta?.requirePermissionForAllTools !== false)
  ) {
    return { ok: true, mechanism: "requirePermissionForAllTools" };
  }

  const version = init.agentInfo?.version ? ` (${init.agentInfo.version})` : "";
  const modeNote = currentMode ? ` (session mode: ${currentMode})` : "";
  return {
    ok: false,
    reason:
      `Antigravity ACP server${version} cannot confirm enforceable 3-tool isolation for this session${modeNote}. ` +
      "Built-in file, shell, web, or user-configured tools may run without asking for permission; " +
      "Review Buddy refused to send PR data.",
  };
}

/**
 * Returns true ONLY when a `session/request_permission` request unambiguously
 * targets one of Review Buddy's 3 scoped MCP tools (`review-buddy` server).
 *
 * Bare tool names like `"read_file"` are ALWAYS rejected because Antigravity
 * also exposes a built-in `read_file` tool.
 */
export function isAllowedReviewToolPermission(
  params: AcpPermissionParams,
  allowedTools: ReadonlySet<string>,
): boolean {
  const call = params.toolCall;
  if (!call) return false;

  // 1. Structured MCP metadata, if provided by the ACP server.
  const meta = asRecord(call._meta);
  const mcpMeta = asRecord(meta?.mcp ?? meta?.mcpTool);
  if (mcpMeta) {
    const server = stringOf(mcpMeta.serverName ?? mcpMeta.server);
    const tool = stringOf(mcpMeta.toolName ?? mcpMeta.tool ?? mcpMeta.name);
    if (server === MCP_SERVER_NAME && tool && allowedTools.has(tool)) return true;
    // If MCP metadata names another server or unknown tool, never approve.
    if (server || tool) return false;
  }

  // 2. Qualified tool names (`mcp__review-buddy__<tool>` or `review-buddy/<tool>`).
  for (const candidate of [call.name, call.title]) {
    const extracted = extractReviewBuddyToolName(candidate);
    if (extracted && allowedTools.has(extracted)) return true;
  }

  return false;
}

function extractReviewBuddyToolName(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const trimmed = raw.trim();
  const mcpPrefix = `mcp__${MCP_SERVER_NAME}__`;
  if (trimmed.startsWith(mcpPrefix)) return trimmed.slice(mcpPrefix.length);
  const slashPrefix = `${MCP_SERVER_NAME}/`;
  if (trimmed.startsWith(slashPrefix)) return trimmed.slice(slashPrefix.length);
  const colonPrefix = `${MCP_SERVER_NAME}:`;
  if (trimmed.startsWith(colonPrefix)) return trimmed.slice(colonPrefix.length);
  return undefined;
}

function approvePermission(params: AcpPermissionParams): Record<string, unknown> {
  const options = params.options ?? [];
  const allow =
    options.find((o) => o.kind === "allow_once") ??
    options.find((o) => o.kind === "allow_always") ??
    options.find((o) => /allow/i.test(o.optionId));
  if (!allow) return { outcome: { outcome: "cancelled" } };
  return { outcome: { outcome: "selected", optionId: allow.optionId } };
}

function rejectPermission(params: AcpPermissionParams): Record<string, unknown> {
  const options = params.options ?? [];
  const reject =
    options.find((o) => o.kind === "reject_once") ??
    options.find((o) => o.kind === "reject_always") ??
    options.find((o) => /reject|deny/i.test(o.optionId));
  if (!reject) return { outcome: { outcome: "cancelled" } };
  return { outcome: { outcome: "selected", optionId: reject.optionId } };
}

function extractSessionModel(session: AcpSessionNewResult): string | undefined {
  if (typeof session.models?.currentModelId === "string" && session.models.currentModelId) {
    return session.models.currentModelId;
  }
  const modelOpt = session.configOptions?.find((o) => o.id === "model");
  if (typeof modelOpt?.currentValue === "string" && modelOpt.currentValue) {
    return modelOpt.currentValue;
  }
  const metaModel = session._meta?.antigravity?.model;
  return typeof metaModel === "string" && metaModel ? metaModel : undefined;
}

function extractUpdateModel(update: Record<string, unknown>): string | undefined {
  const type = stringOf(update.sessionUpdate ?? update.type);
  if (type === "config_option_update") {
    const options = Array.isArray(update.configOptions) ? update.configOptions : [];
    for (const item of options) {
      if (isRecord(item) && item.id === "model" && typeof item.currentValue === "string") {
        return item.currentValue;
      }
    }
  }
  const meta = asRecord(asRecord(update._meta)?.antigravity);
  if (typeof meta?.model === "string" && meta.model) return meta.model;
  return undefined;
}

function extractMessageChunk(update: Record<string, unknown>): string | undefined {
  const type = stringOf(update.sessionUpdate ?? update.type);
  if (type !== "agent_message_chunk") return undefined;
  const content = asRecord(update.content);
  if (content?.type === "text" && typeof content.text === "string") return content.text;
  if (typeof update.text === "string") return update.text;
  return undefined;
}

/**
 * Watches ACP `session/update` tool call events for `submit_review` so the UI
 * displays the `writing` phase and chapter titles as Antigravity writes them.
 */
class AcpWritingWatcher {
  readonly #announcedCalls = new Set<string>();
  readonly #announcedTitles = new Map<string, number>();

  constructor(private readonly progress: (p: ReviewProgress) => void) {}

  handleUpdate(update: Record<string, unknown>): void {
    const type = stringOf(update.sessionUpdate ?? update.type);
    if (type !== "tool_call" && type !== "tool_call_update") return;
    const callId = stringOf(update.toolCallId) ?? "submit_review";
    const name = extractReviewBuddyToolName(update.name ?? update.title);
    const isSubmit =
      name === "submit_review" ||
      this.#announcedCalls.has(callId) ||
      (typeof update.title === "string" && /\bsubmit_review\b/.test(update.title));
    if (!isSubmit) return;

    if (!this.#announcedCalls.has(callId)) {
      this.#announcedCalls.add(callId);
      this.progress({ phase: "writing", step: "Antigravity is writing the review" });
    }

    const rawInput = update.rawInput;
    const json =
      typeof rawInput === "string"
        ? rawInput
        : rawInput && typeof rawInput === "object"
          ? JSON.stringify(rawInput)
          : "";
    if (!json) return;

    const titles = chapterTitles(json);
    const seen = this.#announcedTitles.get(callId) ?? 0;
    for (let i = seen; i < titles.length; i++) {
      this.progress({ phase: "writing", step: `Writing chapter ${i + 1}: ${titles[i]}` });
    }
    this.#announcedTitles.set(callId, Math.max(seen, titles.length));
  }
}

export function classifyAntigravityError(
  error: unknown,
  stderr: string,
): { kind: "provider" | "agent"; message: string } {
  const raw = error instanceof Error ? error.message : String(error);
  const combined = stderr ? `${raw}\n${stderr}` : raw;

  if (
    (error instanceof AcpRpcError && error.code === -32000 && /auth/i.test(raw)) ||
    /authentication required|not signed in|agy login|unauthenticated|unauthorized|login expired|invalid credentials/i.test(
      combined,
    )
  ) {
    return {
      kind: "provider",
      message: `Antigravity is not signed in, or the login expired. Run \`agy login\` in a terminal, then try again.\n${raw}`,
    };
  }

  if (
    /resource_exhausted|quota|rate limit|too many requests|\b429\b|overloaded|service unavailable|\b503\b|billing|model not found/i.test(
      combined,
    )
  ) {
    return {
      kind: "provider",
      message: `Antigravity could not complete the request (quota or service limit).\n${combined}`,
    };
  }

  if (error instanceof AcpProcessError || error instanceof AcpRpcError) {
    return { kind: "provider", message: combined };
  }

  return { kind: "provider", message: combined };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return isRecord(value) ? value : undefined;
}

function stringOf(value: unknown): string | undefined {
  return typeof value === "string" && value ? value : undefined;
}
