/**
 * Antigravity ACP protocol types, isolation/permission policy, progress parsing,
 * and error classification helpers.
 */
import { AcpRpcError } from "../acp-client.ts";
import { compareVersions, parseAntigravityVersion } from "../antigravity-cli.ts";
import { MCP_SERVER_NAME } from "../mcp-http-server.ts";
import type { ReviewProgress } from "../review-tools.ts";
import { chapterTitles } from "./claude.ts";

const ISOLATED_MODES = new Set(["mcp-only", "isolated-mcp", "strict-mcp-only"]);
const BEST_EFFORT_MODES = ["default", "request-review", "ask", "plan"] as const;
const UNSAFE_MODES = new Set([
  "bypass",
  "turbo",
  "always-proceed",
  "dangerously-skip-permissions",
  "yolo",
]);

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
  modes?: { currentModeId?: string; availableModes?: Array<{ id: string; name?: string }> };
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
    args?: unknown;
    rawInput?: unknown;
    _meta?: Record<string, unknown>;
  };
  options?: AcpPermissionOption[];
}

export interface IsolationAssessment {
  ok: boolean;
  /** True when the server explicitly disables or gates all non-review tools. */
  strict?: boolean;
  mechanism?: string;
  reason?: string;
}

export function parseClientInfo(clientApp: string): { name: string; version: string } {
  const [name, version] = clientApp.split("/");
  return { name: name || "review-buddy-desktop", version: version || "0.0.0" };
}

export function checkInitializeVersion(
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
  return sp === true || (isRecord(sp) && sp.append === true);
}

export function findPreferredMode(session: AcpSessionNewResult): string | undefined {
  const available = session.modes?.availableModes ?? [];
  const isolated = available.find((m) => ISOLATED_MODES.has(m.id));
  if (isolated) return isolated.id;
  const current = session.modes?.currentModeId;
  if (current && BEST_EFFORT_MODES.includes(current as (typeof BEST_EFFORT_MODES)[number])) {
    return undefined;
  }
  return BEST_EFFORT_MODES.find((preferred) => available.some((m) => m.id === preferred));
}

/**
 * Evaluates session isolation before sending PR data.
 *
 * Strict isolation is confirmed when the ACP server advertises an isolated mode
 * or explicit tool-isolation capabilities. On current `agy` releases (such as
 * 1.6.7) that lack a built-in `mcp-only` mode, reviews proceed with best-effort
 * isolation (`default` Request Review mode + `--sandbox` + empty temp `cwd` +
 * rejecting all non-`review-buddy` `session/request_permission` calls), while
 * still failing closed if the session is stuck in a permission-bypass mode.
 */
function hasStrictFlag(
  initMeta: Record<string, unknown> | undefined,
  sessionMeta: Record<string, unknown> | undefined,
  key: string,
  expected: unknown,
): boolean {
  return (
    sessionMeta?.[key] === expected ||
    (initMeta?.[key] === expected && sessionMeta?.[key] !== false)
  );
}

export function assessSessionIsolation(
  init: AcpInitializeResult,
  session: AcpSessionNewResult,
): IsolationAssessment {
  const initMeta = asRecord(init.agentCapabilities?._meta?.antigravity);
  const sessionMeta = asRecord(session._meta?.antigravity);
  const currentMode = session.modes?.currentModeId;

  if (currentMode && ISOLATED_MODES.has(currentMode)) {
    return { ok: true, strict: true, mechanism: `mode:${currentMode}` };
  }
  if (hasStrictFlag(initMeta, sessionMeta, "builtinToolsDisabled", true)) {
    return { ok: true, strict: true, mechanism: "builtinToolsDisabled" };
  }
  if (
    sessionMeta?.toolIsolation === true ||
    hasStrictFlag(initMeta, sessionMeta, "toolIsolation", "mcp-only")
  ) {
    return { ok: true, strict: true, mechanism: "toolIsolation" };
  }
  if (hasStrictFlag(initMeta, sessionMeta, "requirePermissionForAllTools", true)) {
    return { ok: true, strict: true, mechanism: "requirePermissionForAllTools" };
  }
  if (currentMode && UNSAFE_MODES.has(currentMode.toLowerCase())) {
    const version = init.agentInfo?.version ? ` (${init.agentInfo.version})` : "";
    return {
      ok: false,
      strict: false,
      reason:
        `Antigravity ACP server${version} is running in permission-bypass mode (${currentMode}) ` +
        "and could not switch to a safer mode; Review Buddy refused to send PR data.",
    };
  }
  return {
    ok: true,
    strict: false,
    mechanism: currentMode ? `best-effort:mode:${currentMode}` : "best-effort",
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

  const meta = asRecord(call._meta);
  const mcpMeta = asRecord(meta?.mcp ?? meta?.mcpTool);
  if (mcpMeta) {
    const server = stringOf(mcpMeta.serverName ?? mcpMeta.server);
    const tool = stringOf(mcpMeta.toolName ?? mcpMeta.tool ?? mcpMeta.name);
    if (server === MCP_SERVER_NAME && tool && allowedTools.has(tool)) return true;
    if (server || tool) return false;
  }

  if (call.name === "call_mcp_tool") {
    const mcpCall = extractCallMcpTool(call.rawInput ?? call.args);
    return mcpCall?.server === MCP_SERVER_NAME && !!mcpCall.tool && allowedTools.has(mcpCall.tool);
  }

  for (const candidate of [call.name, call.title]) {
    const extracted = extractReviewBuddyToolName(candidate);
    if (extracted && allowedTools.has(extracted)) return true;
  }
  return false;
}

function extractCallMcpTool(
  input: unknown,
): { server?: string; tool?: string; args?: unknown } | undefined {
  const rec = asRecord(input);
  if (!rec) return undefined;
  const server = stringOf(rec.ServerName ?? rec.serverName ?? rec.server_name ?? rec.server);
  const tool = stringOf(rec.ToolName ?? rec.toolName ?? rec.tool_name ?? rec.tool);
  if (!server && !tool) return undefined;
  return { server, tool, args: rec.Arguments ?? rec.arguments };
}

function extractReviewBuddyToolName(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const trimmed = raw.trim();
  for (const prefix of [
    `mcp__${MCP_SERVER_NAME}__`,
    `mcp_${MCP_SERVER_NAME}_`,
    `${MCP_SERVER_NAME}/`,
    `${MCP_SERVER_NAME}:`,
  ]) {
    if (trimmed.startsWith(prefix)) return trimmed.slice(prefix.length).trim();
  }
  const mcpCall = new RegExp(`^mcp\\(${MCP_SERVER_NAME}/([^)]+)\\)$`).exec(trimmed);
  return mcpCall ? mcpCall[1]!.trim() : undefined;
}

function selectPermission(
  params: AcpPermissionParams,
  kinds: readonly string[],
  fallback: RegExp,
): Record<string, unknown> {
  const options = params.options ?? [];
  const picked =
    kinds.reduce<AcpPermissionOption | undefined>(
      (found, kind) => found ?? options.find((o) => o.kind === kind),
      undefined,
    ) ?? options.find((o) => fallback.test(o.optionId));
  return picked
    ? { outcome: { outcome: "selected", optionId: picked.optionId } }
    : { outcome: { outcome: "cancelled" } };
}

export const approvePermission = (params: AcpPermissionParams) =>
  selectPermission(params, ["allow_once", "allow_always"], /allow/i);

export const rejectPermission = (params: AcpPermissionParams) =>
  selectPermission(params, ["reject_once", "reject_always"], /reject|deny/i);

export function extractSessionModel(session: AcpSessionNewResult): string | undefined {
  return (
    stringOf(session.models?.currentModelId) ??
    stringOf(session.configOptions?.find((o) => o.id === "model")?.currentValue) ??
    stringOf(session._meta?.antigravity?.model)
  );
}

export function extractUpdateModel(update: Record<string, unknown>): string | undefined {
  if (stringOf(update.sessionUpdate ?? update.type) === "config_option_update") {
    const opts = Array.isArray(update.configOptions) ? update.configOptions : [];
    const found = opts.find((o) => isRecord(o) && o.id === "model");
    if (isRecord(found) && typeof found.currentValue === "string") return found.currentValue;
  }
  return stringOf(asRecord(asRecord(update._meta)?.antigravity)?.model);
}

export function extractMessageChunk(update: Record<string, unknown>): string | undefined {
  if (stringOf(update.sessionUpdate ?? update.type) !== "agent_message_chunk") return undefined;
  const content = asRecord(update.content);
  if (content?.type === "text" && typeof content.text === "string") return content.text;
  return typeof update.text === "string" ? update.text : undefined;
}

/**
 * Watches ACP `session/update` tool call events for `submit_review` so the UI
 * displays the `writing` phase and chapter titles as Antigravity writes them.
 */
export class AcpWritingWatcher {
  readonly #announcedCalls = new Set<string>();
  readonly #announcedTitles = new Map<string, number>();

  constructor(private readonly progress: (p: ReviewProgress) => void) {}

  handleUpdate(update: Record<string, unknown>): void {
    const type = stringOf(update.sessionUpdate ?? update.type);
    if (type !== "tool_call" && type !== "tool_call_update") return;
    const callId = stringOf(update.toolCallId) ?? "submit_review";
    const mcpCall =
      update.name === "call_mcp_tool"
        ? extractCallMcpTool(update.rawInput ?? update.args)
        : undefined;
    const name =
      mcpCall?.server === MCP_SERVER_NAME
        ? mcpCall.tool
        : extractReviewBuddyToolName(update.name ?? update.title);
    const isSubmit = name === "submit_review" || this.#announcedCalls.has(callId);
    if (!isSubmit) return;

    if (!this.#announcedCalls.has(callId)) {
      this.#announcedCalls.add(callId);
      this.progress({ phase: "writing", step: "Antigravity is writing the review" });
    }

    const rawInput = mcpCall ? mcpCall.args : (update.rawInput ?? update.args);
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
  return { kind: "provider", message: combined };
}

export function asRecord(value: unknown): Record<string, unknown> | undefined {
  return isRecord(value) ? value : undefined;
}
const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const stringOf = (v: unknown): string | undefined => (typeof v === "string" && v ? v : undefined);
