import { CliBinary, type CliDeps, type CliSpec, cliCandidates } from "../cli-binary.ts";
import { runCodexTurn } from "../codex-server.ts";
import type {
  AgentCheckResult,
  AgentProvider,
  Binary,
  ProviderResult,
  ProviderRun,
} from "../provider.ts";

export const codexCli: CliSpec = {
  name: "Codex",
  command: "codex",
  candidates: (platform, env, home) => cliCandidates("codex", platform, env, home),
  parseVersion: (output) => /^codex-cli (\d+\.\d+\.\d+)$/.exec(output.trim())?.[1] ?? null,
  update: "Update the Codex CLI",
};

export class CodexProvider extends CliBinary implements AgentProvider {
  readonly id = "codex";
  readonly name = codexCli.name;
  readonly binaryName = codexCli.command;
  readonly installUrl = "https://developers.openai.com/codex/cli/";
  readonly windowsFilter = { name: this.name, extensions: ["exe"] as ["exe"] };

  constructor(chosen: CliDeps["chosen"]) {
    // First stable release with isolatedDynamicTools. Still verify every thread.
    super(codexCli, { chosen, minVersion: "0.179.0" });
  }

  async runReview(run: ProviderRun): Promise<ProviderResult> {
    const { error, errorKind } = await runCodexTurn({
      ...run,
      signal: run.abortController.signal,
    });
    return { turns: 1, error, errorKind };
  }

  async runCheck(binary: Binary): Promise<AgentCheckResult> {
    const started = Date.now();
    const result: AgentCheckResult = { ok: false, durationMs: 0 };
    try {
      const { answer, error } = await runCodexTurn({
        binary,
        prompt: "Reply with exactly the word pong.",
        systemPrompt: "Answer the diagnostic prompt in one word.",
        tools: [],
        signal: AbortSignal.timeout(120_000),
        onProgress() {},
        onModel(model) {
          result.model = model;
        },
      });
      result.answer = answer;
      result.ok = !error && answer === "pong";
      if (!result.ok) result.error = error ?? "Unexpected answer from Codex.";
    } catch (e) {
      result.error = e instanceof Error ? e.message : String(e);
    }
    result.durationMs = Date.now() - started;
    return result;
  }
}
