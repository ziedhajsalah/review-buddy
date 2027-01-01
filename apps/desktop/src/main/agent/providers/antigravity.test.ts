import { afterAll, describe, expect, test } from "bun:test";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fixtureSource } from "../../../fixture/index.ts";
import fixture from "../../../fixture/review.json" with { type: "json" };
import type { ProviderId } from "../../../shared/ipc/index.ts";
import { ANTIGRAVITY_MIN_VERSION } from "../antigravity-cli.ts";
import { ProviderRegistry } from "../registry.ts";
import { runReview } from "../runner.ts";
import {
  AntigravityProvider,
  assessSessionIsolation,
  isAllowedReviewToolPermission,
} from "./antigravity.ts";

const root = mkdtempSync(join(tmpdir(), "rb-agy-provider-test-"));
afterAll(() => rmSync(root, { recursive: true, force: true }));

function memorySettings() {
  let activeProvider: ProviderId | undefined;
  return {
    read: async () => ({ activeProvider }),
    update: async (next: { activeProvider: ProviderId }) => {
      activeProvider = next.activeProvider;
    },
  };
}

/**
 * Fake `agy` binary backed by a small Node.js script so tests exercise the real
 * subprocess spawn, JSON-RPC stdio framing, and real loopback HTTP MCP server.
 */
function createFakeAgy(scenario: Record<string, unknown>) {
  const dir = mkdtempSync(join(root, "fake-agy-"));
  const statePath = join(dir, "state.json");
  const configPath = join(dir, "config.json");
  const scriptPath = join(dir, "fake-acp.mjs");
  const binPath = join(dir, "agy");

  writeFileSync(configPath, JSON.stringify({ statePath, ...scenario }));

  writeFileSync(
    scriptPath,
    `
import { readFileSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline";

const cfg = JSON.parse(readFileSync(${JSON.stringify(configPath)}, "utf8"));
if (process.argv.includes("--version")) {
  process.stdout.write((cfg.cliVersion ?? "1.6.7") + "\\n");
  process.exit(0);
}

const state = {
  argv: process.argv.slice(2),
  cwd: process.cwd(),
  initializeParams: null,
  sessionNewParams: null,
  setModeParams: null,
  promptParams: null,
  permissionOutcomes: [],
  mcpResults: [],
  cancelled: false,
};
const save = () => writeFileSync(cfg.statePath, JSON.stringify(state, null, 2));
save();

let nextServerId = 1000;
const pendingClientReplies = new Map();

function send(msg) {
  process.stdout.write(JSON.stringify(msg) + "\\n");
}

function requestClient(method, params) {
  const id = nextServerId++;
  return new Promise((resolve, reject) => {
    pendingClientReplies.set(id, { resolve, reject });
    send({ jsonrpc: "2.0", id, method, params });
  });
}

async function callMcp(server, method, params) {
  const headers = {
    "content-type": "application/json",
    accept: "application/json, text/event-stream",
  };
  for (const h of server.headers ?? []) headers[h.name] = h.value;
  const res = await fetch(server.url, {
    method: "POST",
    headers,
    body: JSON.stringify({ jsonrpc: "2.0", id: Math.floor(Math.random() * 1e6), method, params }),
  });
  return { status: res.status, json: await res.json() };
}

const rl = createInterface({ input: process.stdin });
rl.on("line", async (line) => {
  if (!line.trim()) return;
  const msg = JSON.parse(line);

  if (msg.id && !msg.method && pendingClientReplies.has(msg.id)) {
    const { resolve, reject } = pendingClientReplies.get(msg.id);
    pendingClientReplies.delete(msg.id);
    if (msg.error) reject(new Error(msg.error.message));
    else resolve(msg.result);
    return;
  }

  if (msg.method === "session/cancel") {
    state.cancelled = true;
    save();
    return;
  }

  if (msg.method === "initialize") {
    state.initializeParams = msg.params;
    save();
    if (cfg.initError) {
      send({ jsonrpc: "2.0", id: msg.id, error: cfg.initError });
      return;
    }
    send({
      jsonrpc: "2.0",
      id: msg.id,
      result: {
        protocolVersion: 1,
        agentInfo: { name: "Antigravity ACP Server", version: cfg.agentVersion ?? "1.6.7" },
        agentCapabilities: {
          mcpCapabilities: { http: cfg.httpMcp !== false },
          _meta: {
            antigravity: {
              ...(cfg.systemPromptCap === false ? {} : { systemPrompt: { append: true } }),
              ...(cfg.initIsolationMeta ?? {}),
            },
          },
        },
      },
    });
    return;
  }

  if (msg.method === "session/new") {
    state.sessionNewParams = msg.params;
    save();
    if (cfg.sessionError) {
      send({ jsonrpc: "2.0", id: msg.id, error: cfg.sessionError });
      return;
    }
    if (cfg.tryEarlyMcpCall && msg.params.mcpServers?.[0]) {
      const early = await callMcp(msg.params.mcpServers[0], "tools/call", {
        name: "get_pr_diff",
        arguments: {},
      });
      state.mcpResults.push({ stage: "early", ...early });
      save();
    }
    send({
      jsonrpc: "2.0",
      id: msg.id,
      result: {
        sessionId: "sess-1",
        modes: cfg.modes ?? {
          currentModeId: "auto",
          availableModes: [{ id: "default" }, { id: "auto" }],
        },
        models: { currentModelId: cfg.model ?? "gemini-4-neon-high" },
        _meta: {
          antigravity: {
            ...(cfg.sessionIsolationMeta ?? {}),
          },
        },
      },
    });
    return;
  }

  if (msg.method === "session/set_mode") {
    state.setModeParams = msg.params;
    save();
    send({ jsonrpc: "2.0", id: msg.id, result: {} });
    return;
  }

  if (msg.method === "session/prompt") {
    state.promptParams = msg.params;
    save();

    if (cfg.hangOnPrompt) {
      return;
    }

    if (cfg.promptError) {
      send({ jsonrpc: "2.0", id: msg.id, error: cfg.promptError });
      return;
    }

    if (cfg.exitDuringPrompt) {
      process.stderr.write(cfg.stderrText ?? "fatal backend crash\\n");
      process.exit(cfg.exitCode ?? 2);
    }

    if (cfg.mode === "check") {
      if (cfg.requestToolDuringCheck) {
        const perm = await requestClient("session/request_permission", {
          sessionId: "sess-1",
          toolCall: { toolCallId: "tc-check", name: "run_command", title: "run_command" },
          options: [
            { optionId: "allow", kind: "allow_once" },
            { optionId: "reject", kind: "reject_once" },
          ],
        });
        state.permissionOutcomes.push({ tool: "run_command", perm });
        save();
      }
      send({
        jsonrpc: "2.0",
        method: "session/update",
        params: {
          sessionId: "sess-1",
          update: {
            sessionUpdate: "agent_message_chunk",
            content: { type: "text", text: cfg.checkAnswer ?? "pong" },
          },
        },
      });
      send({ jsonrpc: "2.0", id: msg.id, result: { stopReason: "end_turn" } });
      return;
    }

    const mcp = state.sessionNewParams?.mcpServers?.[0];

    if (cfg.permissionProbes) {
      for (const probe of cfg.permissionProbes) {
        const perm = await requestClient("session/request_permission", {
          sessionId: "sess-1",
          toolCall: probe,
          options: [
            { optionId: "opt-allow", kind: "allow_once" },
            { optionId: "opt-reject", kind: "reject_once" },
          ],
        });
        state.permissionOutcomes.push({ probe, perm });
        save();
      }
    }

    if (cfg.reviewFlow && mcp) {
      const diffRes = await callMcp(mcp, "tools/call", { name: "get_pr_diff", arguments: {} });
      state.mcpResults.push({ tool: "get_pr_diff", ...diffRes });

      const readRes = await callMcp(mcp, "tools/call", {
        name: "read_file",
        arguments: { path: "src/retry.ts" },
      });
      state.mcpResults.push({ tool: "read_file", ...readRes });

      if (cfg.reviewFlow === "retry") {
        const bad = structuredClone(cfg.reviewPayload);
        bad.chapters[0].files[0].path = "src/missing.ts";
        send({
          jsonrpc: "2.0",
          method: "session/update",
          params: {
            sessionId: "sess-1",
            update: {
              sessionUpdate: "tool_call",
              toolCallId: "submit-1",
              name: "mcp__review-buddy__submit_review",
              rawInput: bad,
            },
          },
        });
        const firstSubmit = await callMcp(mcp, "tools/call", {
          name: "submit_review",
          arguments: bad,
        });
        state.mcpResults.push({ tool: "submit_review_1", ...firstSubmit });
      }

      if (cfg.reviewFlow === "happy" || cfg.reviewFlow === "retry" || cfg.reviewFlow === "submit-then-crash") {
        send({
          jsonrpc: "2.0",
          method: "session/update",
          params: {
            sessionId: "sess-1",
            update: {
              sessionUpdate: "tool_call",
              toolCallId: "submit-2",
              name: "call_mcp_tool",
              rawInput: {
                ServerName: "review-buddy",
                ToolName: "submit_review",
                Arguments: JSON.stringify(cfg.reviewPayload),
              },
            },
          },
        });
        const finalSubmit = await callMcp(mcp, "tools/call", {
          name: "submit_review",
          arguments: cfg.reviewPayload,
        });
        state.mcpResults.push({ tool: "submit_review_final", ...finalSubmit });
      }
      save();
    }

    if (cfg.reviewFlow === "submit-then-crash") {
      process.stderr.write("connection reset after submit\\n");
      process.exit(1);
    }

    send({ jsonrpc: "2.0", id: msg.id, result: { stopReason: cfg.stopReason ?? "end_turn" } });
  }
});
`,
  );

  writeFileSync(
    binPath,
    `#!/bin/sh\nexec ${JSON.stringify(process.execPath)} ${JSON.stringify(scriptPath)} "$@"\n`,
  );
  chmodSync(binPath, 0o755);

  const readState = () => {
    try {
      return JSON.parse(readFileSync(statePath, "utf8")) as Record<string, unknown>;
    } catch {
      return {};
    }
  };
  return { binPath, readState };
}

function makeProvider(binPath: string, checkTimeoutMs?: number) {
  return new AntigravityProvider(
    {
      minVersion: ANTIGRAVITY_MIN_VERSION,
      chosen: { get: async () => binPath, set: async () => {} },
    },
    "review-buddy-desktop/test",
    { checkTimeoutMs },
  );
}

describe("isolation and permission helpers", () => {
  test("assessSessionIsolation allows best-effort isolation in default mode and fails closed in bypass modes", () => {
    const defaultRes = assessSessionIsolation(
      {
        agentInfo: { version: "1.6.7" },
        agentCapabilities: {
          mcpCapabilities: { http: true },
          _meta: { antigravity: { systemPrompt: { append: true }, autoReview: true } },
        },
      },
      {
        sessionId: "s1",
        modes: { currentModeId: "default", availableModes: [{ id: "default" }, { id: "auto" }] },
      },
    );
    expect(defaultRes).toMatchObject({
      ok: true,
      strict: false,
      mechanism: "best-effort:mode:default",
    });

    const bypassRes = assessSessionIsolation(
      {
        agentInfo: { version: "1.6.7" },
        agentCapabilities: { mcpCapabilities: { http: true } },
      },
      {
        sessionId: "s1",
        modes: { currentModeId: "bypass", availableModes: [{ id: "bypass" }] },
      },
    );
    expect(bypassRes.ok).toBe(false);
    expect(bypassRes.reason).toContain("permission-bypass mode (bypass)");
    expect(bypassRes.reason).toContain("1.6.7");
  });

  test("assessSessionIsolation marks strict isolation when server confirms builtinToolsDisabled or mcp-only mode", () => {
    expect(
      assessSessionIsolation(
        { agentCapabilities: { mcpCapabilities: { http: true } } },
        { sessionId: "s1", _meta: { antigravity: { builtinToolsDisabled: true } } },
      ),
    ).toMatchObject({ ok: true, strict: true, mechanism: "builtinToolsDisabled" });

    expect(
      assessSessionIsolation(
        { agentCapabilities: { mcpCapabilities: { http: true } } },
        { sessionId: "s1", modes: { currentModeId: "mcp-only" } },
      ),
    ).toMatchObject({ ok: true, strict: true, mechanism: "mode:mcp-only" });
  });

  test("isAllowedReviewToolPermission approves only qualified review-buddy MCP tools, never bare read_file", () => {
    const allowed = new Set(["get_pr_diff", "read_file", "submit_review"]);
    expect(
      isAllowedReviewToolPermission(
        { toolCall: { name: "mcp__review-buddy__get_pr_diff" } },
        allowed,
      ),
    ).toBe(true);
    expect(
      isAllowedReviewToolPermission({ toolCall: { title: "review-buddy/read_file" } }, allowed),
    ).toBe(true);
    expect(
      isAllowedReviewToolPermission(
        {
          toolCall: {
            name: "submit_review",
            _meta: { mcp: { serverName: "review-buddy", toolName: "submit_review" } },
          },
        },
        allowed,
      ),
    ).toBe(true);

    expect(
      isAllowedReviewToolPermission({ toolCall: { name: "mcp_review-buddy_read_file" } }, allowed),
    ).toBe(true);
    expect(
      isAllowedReviewToolPermission(
        {
          toolCall: {
            name: "call_mcp_tool",
            rawInput: { ServerName: "review-buddy", ToolName: "get_pr_diff", Arguments: "{}" },
          },
        },
        allowed,
      ),
    ).toBe(true);
    expect(
      isAllowedReviewToolPermission(
        {
          toolCall: {
            name: "call_mcp_tool",
            args: { ServerName: "review-buddy", ToolName: "submit_review", Arguments: "{}" },
          },
        },
        allowed,
      ),
    ).toBe(true);

    // Built-in tools (including bare `read_file`) and other MCP servers MUST be rejected.
    for (const toolCall of [
      { name: "read_file", title: "read_file" },
      { name: "run_command" },
      { name: "search_web" },
      { name: "mcp__other-server__read_file" },
      { name: "mcp_other-server_read_file" },
      { name: "review-buddy/delete_repo" },
      {
        name: "call_mcp_tool",
        rawInput: { ServerName: "other-server", ToolName: "get_pr_diff", Arguments: "{}" },
      },
      {
        name: "call_mcp_tool",
        rawInput: { ServerName: "review-buddy", ToolName: "delete_repo", Arguments: "{}" },
      },
      { name: "call_mcp_tool", rawInput: {} },
      { _meta: { mcp: { serverName: "filesystem", toolName: "read_file" } } },
    ]) {
      expect(isAllowedReviewToolPermission({ toolCall }, allowed)).toBe(false);
    }
  });
});

describe.skipIf(process.platform === "win32")("AntigravityProvider with fake ACP server", () => {
  test("happy-path 3-tool review with anchor retry, progress streaming, and permission gating", async () => {
    const { binPath, readState } = createFakeAgy({
      sessionIsolationMeta: { builtinToolsDisabled: true },
      reviewFlow: "retry",
      reviewPayload: fixture.agent,
      permissionProbes: [
        { toolCallId: "p1", name: "mcp__review-buddy__get_pr_diff" },
        { toolCallId: "p2", name: "read_file" }, // built-in bare read_file -> MUST reject!
        { toolCallId: "p3", name: "run_command" }, // built-in shell -> MUST reject!
        { toolCallId: "p4", name: "mcp__review-buddy__submit_review" },
      ],
    });
    const steps: string[] = [];
    const result = await runReview(makeProvider(binPath), {
      label: "octocat/hello-world#42",
      source: fixtureSource(),
      systemPrompt: "THE DESKTOP PROMPT",
      onProgress: ({ phase, step }) => steps.push(`${phase}: ${step}`),
    });

    expect(result).toMatchObject({
      ok: true,
      submissions: 2,
      warnings: [],
      model: "gemini-4-neon-high",
    });
    expect(result.review!.meta.generatedBy).toBe("gemini-4-neon-high");
    expect(steps).toContain("reading: Reading the diff");
    expect(steps).toContain("reading: Reading src/retry.ts");
    expect(steps).toContain("writing: Antigravity is writing the review");
    expect(steps).toContain(`writing: Writing chapter 1: ${fixture.agent.chapters[0]!.title}`);
    expect(steps).toContain("checking: Review submitted");

    const state = readState();
    expect(state.argv).toEqual([
      "acp",
      "--stdio",
      "--include-default-customizations=false",
      "--sandbox",
    ]);
    const sessionNew = state.sessionNewParams as {
      mcpServers: Array<{
        type: string;
        name: string;
        url: string;
        headers: Array<{ name: string; value: string }>;
      }>;
      _meta?: { antigravity?: { systemPrompt?: { append?: string } } };
    };
    expect(sessionNew.mcpServers).toHaveLength(1);
    expect(sessionNew.mcpServers[0]).toMatchObject({ type: "http", name: "review-buddy" });
    expect(sessionNew.mcpServers[0]!.url).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/mcp$/);
    expect(sessionNew.mcpServers[0]!.headers[0]!.name).toBe("Authorization");
    expect(sessionNew.mcpServers[0]!.headers[0]!.value).toMatch(/^Bearer [a-f0-9]{64}$/);
    expect(sessionNew._meta?.antigravity?.systemPrompt?.append).toBe("THE DESKTOP PROMPT");

    // Permission decisions: only qualified review-buddy tools approved; built-ins rejected.
    const outcomes = state.permissionOutcomes as Array<{
      probe: { name: string };
      perm: { outcome: { optionId: string } };
    }>;
    expect(outcomes.map((o) => [o.probe.name, o.perm.outcome.optionId])).toEqual([
      ["mcp__review-buddy__get_pr_diff", "opt-allow"],
      ["read_file", "opt-reject"],
      ["run_command", "opt-reject"],
      ["mcp__review-buddy__submit_review", "opt-allow"],
    ]);

    // Loopback HTTP MCP server must be closed after run finishes.
    await expect(fetch(sessionNew.mcpServers[0]!.url)).rejects.toThrow();
  });

  test("falls back to prepending systemPrompt when capability is absent, and activates mcp-only mode", async () => {
    const { binPath, readState } = createFakeAgy({
      systemPromptCap: false,
      modes: { currentModeId: "auto", availableModes: [{ id: "auto" }, { id: "mcp-only" }] },
      reviewFlow: "happy",
      reviewPayload: fixture.agent,
    });
    const result = await runReview(makeProvider(binPath), {
      label: "octocat/hello-world#42",
      source: fixtureSource(),
      systemPrompt: "THE DESKTOP PROMPT",
    });
    expect(result.ok).toBe(true);
    const state = readState();
    expect(state.setModeParams).toEqual({ sessionId: "sess-1", modeId: "mcp-only" });
    expect((state.sessionNewParams as Record<string, unknown>)._meta).toBeUndefined();
    const promptBlocks = (state.promptParams as { prompt: Array<{ text: string }> }).prompt;
    expect(promptBlocks[0]!.text).toContain("THE DESKTOP PROMPT");
    expect(promptBlocks[0]!.text).toContain("octocat/hello-world#42");
  });

  test("does not advertise model selection and ignores Claude model/effort overrides via ProviderRegistry", async () => {
    const { binPath } = createFakeAgy({
      sessionIsolationMeta: { builtinToolsDisabled: true },
      reviewFlow: "happy",
      reviewPayload: fixture.agent,
    });
    const provider = makeProvider(binPath);
    const registry = await ProviderRegistry.load([provider], memorySettings());
    const status = await registry.status();
    expect(status.providers[0]).toMatchObject({ id: "antigravity", supportsModels: false });

    const result = await registry.runReview("antigravity", {
      label: "octocat/hello-world#42",
      source: fixtureSource(),
      systemPrompt: "THE DESKTOP PROMPT",
      choice: { model: "opus", effort: "max" },
    });
    expect(result).toMatchObject({ ok: true, model: "gemini-4-neon-high" });
    expect(result.effort).toBeUndefined();
  });

  test("runs in default mode with best-effort isolation and steps down from auto mode", async () => {
    const { binPath, readState } = createFakeAgy({
      // Mimics agy 1.6.7 starting in auto mode with default available.
      modes: { currentModeId: "auto", availableModes: [{ id: "default" }, { id: "auto" }] },
      reviewFlow: "happy",
      reviewPayload: fixture.agent,
      permissionProbes: [
        { toolCallId: "p1", name: "review-buddy: get_pr_diff" },
        { toolCallId: "p2", name: "read_file" },
      ],
    });
    const result = await runReview(makeProvider(binPath), {
      label: "octocat/hello-world#42",
      source: fixtureSource(),
      systemPrompt: "THE DESKTOP PROMPT",
    });

    expect(result).toMatchObject({ ok: true, submissions: 1, model: "gemini-4-neon-high" });
    const state = readState();
    expect(state.setModeParams).toEqual({ sessionId: "sess-1", modeId: "default" });
    const outcomes = state.permissionOutcomes as Array<{
      probe: { name: string };
      perm: { outcome: { optionId: string } };
    }>;
    expect(outcomes.map((o) => [o.probe.name, o.perm.outcome.optionId])).toEqual([
      ["review-buddy: get_pr_diff", "opt-allow"],
      ["read_file", "opt-reject"],
    ]);
  });

  test("fails closed BEFORE sending PR data when stuck in a permission-bypass mode", async () => {
    const { binPath, readState } = createFakeAgy({
      modes: { currentModeId: "bypass", availableModes: [{ id: "bypass" }] },
      tryEarlyMcpCall: true,
    });
    const result = await runReview(makeProvider(binPath), {
      label: "octocat/hello-world#42",
      source: fixtureSource(),
      systemPrompt: "THE DESKTOP PROMPT",
    });

    expect(result).toMatchObject({ ok: false, errorKind: "provider" });
    expect(result.error).toContain("permission-bypass mode");
    expect(result.error).toContain("refused to send PR data");

    const state = readState();
    // session/prompt MUST NEVER have been called.
    expect(state.promptParams).toBeNull();
    // Even an attempted early MCP tools/call during session/new MUST be locked!
    const early = (
      state.mcpResults as Array<{
        stage: string;
        json: { result: { isError?: boolean; content: Array<{ text: string }> } };
      }>
    )[0]!;
    expect(early.stage).toBe("early");
    expect(early.json.result.isError).toBe(true);
    expect(early.json.result.content[0]!.text).toContain("locked");

    // Loopback MCP server must be closed even on fail-closed exit.
    const url = (state.sessionNewParams as { mcpServers: Array<{ url: string }> }).mcpServers[0]!
      .url;
    await expect(fetch(url)).rejects.toThrow();
  });

  test("fails closed when HTTP MCP capability is missing or ACP version is too old", async () => {
    const noHttp = createFakeAgy({ httpMcp: false });
    const r1 = await runReview(makeProvider(noHttp.binPath), {
      label: "octocat/hello-world#42",
      source: fixtureSource(),
      systemPrompt: "prompt",
    });
    expect(r1).toMatchObject({ ok: false, errorKind: "provider" });
    expect(r1.error).toContain("mcpCapabilities.http");
    expect(noHttp.readState().sessionNewParams).toBeNull();

    const oldAcp = createFakeAgy({ cliVersion: "1.6.7", agentVersion: "1.5.0" });
    const r2 = await runReview(makeProvider(oldAcp.binPath), {
      label: "octocat/hello-world#42",
      source: fixtureSource(),
      systemPrompt: "prompt",
    });
    expect(r2).toMatchObject({ ok: false, errorKind: "provider" });
    expect(r2.error).toContain("1.5.0 is too old");
    expect(oldAcp.readState().sessionNewParams).toBeNull();
  });

  test("classifies auth, quota, crash, no-submission, and preserves latest valid submission", async () => {
    const auth = createFakeAgy({
      sessionError: { code: -32000, message: "Authentication required" },
    });
    const rAuth = await runReview(makeProvider(auth.binPath), {
      label: "octocat/hello-world#42",
      source: fixtureSource(),
      systemPrompt: "prompt",
    });
    expect(rAuth).toMatchObject({ ok: false, errorKind: "provider" });
    expect(rAuth.error).toContain("agy login");

    const quota = createFakeAgy({
      sessionIsolationMeta: { builtinToolsDisabled: true },
      promptError: { code: -32000, message: "RESOURCE_EXHAUSTED: 429 quota exceeded" },
    });
    const rQuota = await runReview(makeProvider(quota.binPath), {
      label: "octocat/hello-world#42",
      source: fixtureSource(),
      systemPrompt: "prompt",
    });
    expect(rQuota).toMatchObject({ ok: false, errorKind: "provider" });
    expect(rQuota.error).toContain("quota");

    const crash = createFakeAgy({
      sessionIsolationMeta: { builtinToolsDisabled: true },
      exitDuringPrompt: true,
      stderrText: "panic: backend crashed",
    });
    const rCrash = await runReview(makeProvider(crash.binPath), {
      label: "octocat/hello-world#42",
      source: fixtureSource(),
      systemPrompt: "prompt",
    });
    expect(rCrash).toMatchObject({ ok: false, errorKind: "provider" });
    expect(rCrash.error).toContain("panic: backend crashed");

    const noSub = createFakeAgy({
      sessionIsolationMeta: { builtinToolsDisabled: true },
    });
    const rNoSub = await runReview(makeProvider(noSub.binPath), {
      label: "octocat/hello-world#42",
      source: fixtureSource(),
      systemPrompt: "prompt",
    });
    expect(rNoSub).toMatchObject({ ok: false, errorKind: "agent" });
    expect(rNoSub.error).toContain("without submitting a review");

    const recovered = createFakeAgy({
      sessionIsolationMeta: { builtinToolsDisabled: true },
      reviewFlow: "submit-then-crash",
      reviewPayload: fixture.agent,
    });
    const rRecovered = await runReview(makeProvider(recovered.binPath), {
      label: "octocat/hello-world#42",
      source: fixtureSource(),
      systemPrompt: "prompt",
    });
    expect(rRecovered).toMatchObject({ ok: true, submissions: 1 });
  });

  test("abort cancels the ACP turn, kills the subprocess, and closes the loopback MCP server", async () => {
    const { binPath, readState } = createFakeAgy({
      sessionIsolationMeta: { builtinToolsDisabled: true },
      hangOnPrompt: true,
    });
    const stop = new AbortController();
    const pending = runReview(makeProvider(binPath), {
      label: "octocat/hello-world#42",
      source: fixtureSource(),
      systemPrompt: "prompt",
      signal: stop.signal,
    });

    // Wait until session/prompt has been received by the fake ACP process.
    const deadline = Date.now() + 5_000;
    while (Date.now() < deadline && !readState().promptParams) {
      await new Promise((r) => setTimeout(r, 25));
    }
    expect(readState().promptParams).not.toBeNull();

    stop.abort();
    const result = await pending;
    expect(result).toMatchObject({ ok: false, error: "stopped", errorKind: "stopped" });

    const state = readState();
    const url = (state.sessionNewParams as { mcpServers: Array<{ url: string }> }).mcpServers[0]!
      .url;
    await expect(fetch(url)).rejects.toThrow();
  });

  test("--agent-check --provider=antigravity verifies launch, login, pong, and rejects tools", async () => {
    const good = createFakeAgy({
      mode: "check",
      checkAnswer: "pong",
      requestToolDuringCheck: true,
    });
    const registry = await ProviderRegistry.load([makeProvider(good.binPath)], memorySettings());

    const ok = await registry.runCheck("antigravity");
    expect(ok).toMatchObject({
      ok: true,
      answer: "pong",
      model: "gemini-4-neon-high",
      agyPath: good.binPath,
      agyVersion: "1.6.7",
    });
    const outcomes = good.readState().permissionOutcomes as Array<{
      tool: string;
      perm: { outcome: { optionId: string } };
    }>;
    expect(outcomes[0]!.perm.outcome.optionId).toBe("reject");

    const unauth = createFakeAgy({
      mode: "check",
      sessionError: { code: -32000, message: "Authentication required" },
    });
    const rUnauth = await makeProvider(unauth.binPath).runCheck({
      path: unauth.binPath,
      version: "1.6.7",
    });
    expect(rUnauth.ok).toBe(false);
    expect(rUnauth.error).toContain("agy login");

    const badAnswer = createFakeAgy({ mode: "check", checkAnswer: "hello" });
    const rBad = await makeProvider(badAnswer.binPath).runCheck({
      path: badAnswer.binPath,
      version: "1.6.7",
    });
    expect(rBad).toMatchObject({ ok: false, answer: "hello", error: "unexpected answer" });

    const hung = createFakeAgy({ mode: "check", hangOnPrompt: true });
    const rTimeout = await makeProvider(hung.binPath, 150).runCheck({
      path: hung.binPath,
      version: "1.6.7",
    });
    expect(rTimeout).toMatchObject({ ok: false, error: "timed out" });
  });
});
