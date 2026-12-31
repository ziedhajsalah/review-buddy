import { tmpdir } from "node:os";
import type { SDKMessage } from "@anthropic-ai/claude-agent-sdk";
import { z } from "zod";
import { ClaudeCode, type ClaudeCodeDeps } from "../claude-code.ts";
import { createModelDefault, type ModelChoiceStorage } from "../model-default.ts";
import { fetchSupportedModels, ModelCatalog, type ModelsQueryFn } from "../models.ts";
import type {
  AgentCheckResult,
  AgentProvider,
  Binary,
  ProviderResult,
  ProviderRun,
} from "../provider.ts";
import type { ReviewProgress, ReviewTool } from "../review-tools.ts";

type McpSdk = Pick<typeof import("@anthropic-ai/claude-agent-sdk"), "createSdkMcpServer" | "tool">;
export type QueryFn = ModelsQueryFn;

const SERVER_NAME = "review-buddy";

export class ClaudeProvider extends ClaudeCode implements AgentProvider {
  readonly id = "claude";
  readonly name = "Claude Code";
  readonly installUrl = "https://code.claude.com/docs/en/setup";
  readonly binaryName = "claude";
  readonly windowsFilter = { name: this.name, extensions: ["exe"] as ["exe"] };

  readonly models;

  constructor(
    deps: ClaudeCodeDeps & { modelStorage: ModelChoiceStorage },
    private readonly clientApp: string,
    private readonly loadSdk: () => Promise<McpSdk & { query: QueryFn }>,
  ) {
    super(deps);
    const catalog = new ModelCatalog({
      fetch: async () => {
        const status = await this.check();
        if (status.state !== "ok" || !status.path)
          throw new Error(status.message ?? "Claude Code is unavailable.");
        const { query } = await this.loadSdk();
        return fetchSupportedModels(query, {
          pathToClaudeCodeExecutable: status.path,
          clientApp,
          cwd: tmpdir(),
        });
      },
      log: (line) => console.warn(`[review-buddy] ${line}`),
    });
    this.models = { catalog, default: createModelDefault(deps.modelStorage, catalog) };
  }

  override async choose(path: string | undefined) {
    const status = await super.choose(path);
    this.models.catalog.forget();
    return status;
  }

  async runCheck(binary: Binary): Promise<ClaudeCheckResult> {
    const { query } = await this.loadSdk();
    return {
      ...(await runAgentCheck(query, {
        pathToClaudeCodeExecutable: binary.path,
        clientApp: this.clientApp,
      })),
      claudePath: binary.path,
    };
  }

  async runReview(run: ProviderRun): Promise<ProviderResult> {
    const sdk = await this.loadSdk();
    const { query } = sdk;
    const server = reviewServer(sdk, run.tools);
    const { abortController, onProgress: progress } = run;
    abortController.signal.throwIfAborted();
    const stderr: string[] = [];
    let claudeError: string | undefined;
    const result: ProviderResult = {};
    try {
      const q = query({
        prompt: run.prompt,
        options: {
          abortController,
          pathToClaudeCodeExecutable: run.binary.path,
          systemPrompt: run.systemPrompt,
          ...(run.choice?.model ? { model: run.choice.model } : {}),
          ...(run.choice?.effort ? { effort: run.choice.effort } : {}),
          // Not the user's projects: no CLAUDE.md, settings, plugins or saved session.
          cwd: tmpdir(),
          settingSources: [],
          // No built-in tools at all; the review tools are the only ones, and
          // anything else is denied without asking.
          tools: [],
          mcpServers: { [SERVER_NAME]: server },
          strictMcpConfig: true,
          allowedTools: run.tools.map(({ name }) => `mcp__${SERVER_NAME}__${name}`),
          permissionMode: "dontAsk",
          maxTurns: 40,
          persistSession: false,
          // Streamed output: the review is seen while Claude writes it.
          includePartialMessages: true,
          env: { ...process.env, CLAUDE_AGENT_SDK_CLIENT_APP: this.clientApp },
          stderr: (data) => stderr.push(data),
        },
      });
      const writing = new WritingWatcher(progress);
      for await (const message of q as AsyncIterable<SDKMessage>) {
        if (message.type === "system" && message.subtype === "init") {
          run.onModel(message.model);
        } else if (message.type === "stream_event") {
          writing.event(message.event as StreamEvent);
        } else if (message.type === "assistant" && message.error) {
          claudeError ??= message.error;
        } else if (message.type === "result") {
          result.turns = message.num_turns;
          result.costUsd = message.total_cost_usd;
          if (message.subtype !== "success") {
            result.error = [message.subtype, ...message.errors].join(": ");
          } else if (message.is_error) {
            result.error = message.result;
          }
        }
      }
    } catch (e) {
      // The SDK can also throw after returning a more useful error.
      if (!result.error) {
        result.error = e instanceof Error ? e.message : String(e);
        result.errorKind = "provider";
      }
    }
    const told = claudeError ? CLAUDE_ERRORS[claudeError] : undefined;
    if (told || /\/login|not logged in|invalid api key/i.test(result.error ?? "")) {
      result.errorKind = "provider";
      if (told) result.error = result.error ? `${told}\n${result.error}` : told;
    }
    if (result.error && stderr.length) result.error += `\n${stderr.join("").trim().slice(-2000)}`;
    return result;
  }
}

/** Adapt each run's JSON tool definitions to the SDK's in-process MCP server. */
export function reviewServer({ createSdkMcpServer, tool }: McpSdk, definitions: ReviewTool[]) {
  const tools = definitions.map(({ name, description, inputJsonSchema, execute }) => {
    const schema = z.fromJSONSchema(inputJsonSchema);
    if (!(schema instanceof z.ZodObject)) throw new Error(`${name} schema is not an object`);
    return tool(
      name,
      description,
      schema.shape,
      async (args) => {
        const { text, isError } = await execute(args);
        return { content: [{ type: "text", text }], isError };
      },
      { annotations: { readOnlyHint: name !== "submit_review" } },
    );
  });
  return createSdkMcpServer({ name: SERVER_NAME, tools, alwaysLoad: true });
}

/** The submit_review tool as Claude names it in its output. */
const SUBMIT_TOOL = `mcp__${SERVER_NAME}__submit_review`;

/**
 * The chapter titles complete so far in a submit_review input that is still
 * being written (streamed JSON). Only chapters have a "title" key.
 */
export function chapterTitles(partialJson: string): string[] {
  const titles: string[] = [];
  for (const m of partialJson.matchAll(/(?<!\\)"title"\s*:\s*"((?:[^"\\]|\\.)*)"/g)) {
    try {
      titles.push(JSON.parse(`"${m[1]}"`) as string);
    } catch {
      titles.push(m[1]!);
    }
  }
  return titles;
}

/** What an Agent SDK error code means for the user. */
const CLAUDE_ERRORS: Record<string, string> = {
  authentication_failed:
    "Claude is not signed in, or the login expired. Run `claude /login` in a terminal, then try again.",
  oauth_org_not_allowed:
    "Your Claude login is not allowed for this organization. Run `claude /login` with another account.",
  verification_required: "Claude needs you to verify your account. Run `claude /login`.",
  cloud_credential_error: "Claude could not use its cloud credentials. Check the Claude setup.",
  billing_error: "Claude cannot run for this account (billing). Check your Claude account.",
  account_on_hold: "Your Claude account is on hold. Check your Claude account.",
  rate_limit: "Claude's usage limit is reached. Try again later.",
  overloaded: "Claude is overloaded right now. Try again in a moment.",
  server_error: "Claude had a server error. Try again in a moment.",
  model_not_found: "Claude's model is not available to this account.",
};

/** The streaming events this file reads (Anthropic Messages API stream). */
interface StreamEvent {
  type: string;
  index?: number;
  content_block?: { type: string; name?: string };
  delta?: { type: string; partial_json?: string };
}

/**
 * Watches the stream for a submit_review call being written: says "writing"
 * when it starts, then "Writing chapter N: title" as each title completes.
 */
class WritingWatcher {
  #block: number | undefined;
  #json = "";
  #titles = 0;

  constructor(private readonly progress: (p: ReviewProgress) => void) {}

  event(e: StreamEvent): void {
    if (e.type === "message_start") {
      this.#block = undefined;
    } else if (
      e.type === "content_block_start" &&
      e.content_block?.type === "tool_use" &&
      e.content_block.name === SUBMIT_TOOL
    ) {
      this.#block = e.index;
      this.#json = "";
      this.#titles = 0;
      this.progress({ phase: "writing", step: "Claude Code is writing the review" });
    } else if (
      e.type === "content_block_delta" &&
      e.index === this.#block &&
      e.delta?.type === "input_json_delta"
    ) {
      this.#json += e.delta.partial_json ?? "";
      const titles = chapterTitles(this.#json);
      for (; this.#titles < titles.length; this.#titles++) {
        this.progress({
          phase: "writing",
          step: `Writing chapter ${this.#titles + 1}: ${titles[this.#titles]}`,
        });
      }
    } else if (e.type === "content_block_stop" && e.index === this.#block) {
      this.#block = undefined;
    }
  }
}

interface ClaudeCheckResult extends AgentCheckResult {
  claudeCodeVersion?: string;
  /** The installed Claude Code that answered (US-21). */
  claudePath?: string;
  /**
   * Where the credential came from (see SDKSystemMessage.apiKeySource):
   * "none" with an Anthropic account = the user's Claude login (OAuth);
   * "ANTHROPIC_API_KEY" = an API key from the environment.
   */
  apiKeySource?: string;
  /** From accountInfo(); the email is left out on purpose (this is logged). */
  account?: { subscriptionType?: string; tokenSource?: string; apiProvider?: string };
}

const PROMPT = "Reply with exactly the word: pong";

export async function runAgentCheck(
  query: QueryFn,
  options: { pathToClaudeCodeExecutable: string; clientApp: string; timeoutMs?: number },
): Promise<ClaudeCheckResult> {
  const started = Date.now();
  const result: ClaudeCheckResult = { ok: false, durationMs: 0 };
  const abortController = new AbortController();
  const timer = setTimeout(() => abortController.abort(), options.timeoutMs ?? 120_000);
  const stderr: string[] = [];
  try {
    const q = query({
      prompt: PROMPT,
      options: {
        abortController,
        pathToClaudeCodeExecutable: options.pathToClaudeCodeExecutable,
        // Not the user's projects: no CLAUDE.md, settings, tools or saved session.
        cwd: tmpdir(),
        settingSources: [],
        tools: [],
        maxTurns: 1,
        persistSession: false,
        env: { ...process.env, CLAUDE_AGENT_SDK_CLIENT_APP: options.clientApp },
        stderr: (data) => stderr.push(data),
      },
    });
    for await (const message of q as AsyncIterable<SDKMessage>) {
      if (message.type === "system" && message.subtype === "init") {
        result.model = message.model;
        result.claudeCodeVersion = message.claude_code_version;
        result.apiKeySource = message.apiKeySource;
        const { subscriptionType, tokenSource, apiProvider } = await q.accountInfo();
        result.account = { subscriptionType, tokenSource, apiProvider };
      } else if (message.type === "result") {
        if (message.subtype !== "success") {
          result.error = [message.subtype, ...message.errors].join(": ");
        } else if (message.is_error) {
          // Auth and API failures end here, e.g. "Not logged in · Please run /login".
          result.error = message.result;
        } else {
          result.answer = message.result;
          result.ok = /\bpong\b/i.test(message.result);
          if (!result.ok) result.error = "unexpected answer";
        }
      }
    }
    if (!result.ok && !result.error) result.error = "no result";
  } catch (e) {
    // The SDK also throws after an error result; keep the CLI's own message.
    result.error ??= abortController.signal.aborted ? "timed out" : String(e);
  } finally {
    clearTimeout(timer);
  }
  if (!result.ok && stderr.length) result.error += `\n${stderr.join("").trim().slice(-2000)}`;
  result.durationMs = Date.now() - started;
  return result;
}
