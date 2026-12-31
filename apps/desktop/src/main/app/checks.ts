/** The command-line checks: no window, one JSON line, exit 0 or 1. */
import { app } from "electron";
import type { AgentCheckResult } from "../agent/index.ts";
import { openGitHubPr, parsePrArg, runPrCheck } from "../github/index.ts";
import {
  appSettings,
  createGitHubAuth,
  createPrClones,
  createProviders,
  netFetch,
} from "./services.ts";

/** A diagnostic override never changes the user's saved provider. */
export async function agentCheck(): Promise<void> {
  const providers = await createProviders(appSettings());
  const providerId = app.commandLine.hasSwitch("provider")
    ? app.commandLine.getSwitchValue("provider")
    : providers.snapshot().providerId;
  let result: AgentCheckResult;
  try {
    result = await providers.runCheck(providerId);
  } catch (e) {
    // No usable provider (US-21): the message says what to do.
    result = { ok: false, durationMs: 0, error: e instanceof Error ? e.message : String(e) };
  }
  console.log(`[review-buddy] agent-check ${JSON.stringify({ providerId, ...result })}`);
  app.exit(result.ok ? 0 : 1);
}

/**
 * `--pr-check=<owner/repo#123 | PR URL>`: read a real PR through the GitHub API
 * with the app's GitHub login (US-11), print a summary as one JSON line, exit
 * 0/1. No window.
 */
export async function prCheck(value: string): Promise<void> {
  const github = createGitHubAuth(appSettings());
  const clones = createPrClones(github);
  let fromCopy = false;
  const result = await runPrCheck(async () =>
    openGitHubPr(parsePrArg(value), {
      fetch: netFetch,
      token: () => github.token(),
      // The same fallback as a review (US-19): a PR too large for the API.
      largeDiff: (pr) => {
        fromCopy = true;
        return clones.diff(pr, (step) => console.log(`[review-buddy] pr-check: ${step}`));
      },
    }),
  );
  if (result.diff) result.diff.from = fromCopy ? "local copy" : "api";
  console.log(`[review-buddy] pr-check ${JSON.stringify(result)}`);
  app.exit(result.ok ? 0 : 1);
}
