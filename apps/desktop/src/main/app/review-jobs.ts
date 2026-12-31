import desktopPrompt from "@review-buddy/core/prompts/review-desktop.md?raw";
import { app } from "electron";
import { IPC } from "../../shared/ipc/index.ts";
import { clampChoice } from "../../shared/models/index.ts";
import { type ClaudeCode, ReviewJobs } from "../agent/index.ts";
import { type GitHubAuth, type GitHubRepos, openGitHubPr, type PrClones } from "../github/index.ts";
import type { ReviewStore } from "../reviews/index.ts";
import type { ReviewModels } from "./models.ts";
import { notifyJobEnded } from "./notifications.ts";
import { sendToRenderer } from "./renderer-page.ts";
import { netFetch } from "./services.ts";

/** Calls `fn` once, `ms` after the first of a burst of calls. */
function atMostEvery(ms: number, fn: () => void): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return () => {
    if (timer) return;
    timer = setTimeout(() => {
      timer = undefined;
      fn();
    }, ms);
  };
}

/**
 * The agent reviews, one after another (US-12, US-14): GitHubApiSource with
 * the app's GitHub login, then the Agent SDK with the desktop prompt and the
 * review tools. The SDK is loaded on the first run only. A PR that opens makes
 * its repository "recently used".
 */
export function createReviewJobs(
  store: ReviewStore,
  github: GitHubAuth,
  repos: GitHubRepos,
  claudeCode: ClaudeCode,
  clones: PrClones,
  models: ReviewModels,
): ReviewJobs {
  const jobs: ReviewJobs = new ReviewJobs({
    store,
    open: async (ref, signal, onProgress) => {
      const source = await openGitHubPr(ref, {
        fetch: netFetch,
        token: () => github.token(),
        signal,
        // Too large for the API (US-19): git, from a local copy.
        largeDiff: (pr) => clones.diff(pr, (step) => onProgress({ phase: "github", step }), signal),
      });
      // Before the job shows the PR's head, which makes the repository list
      // read its recent repos again.
      await repos.markUsed(`${ref.owner}/${ref.repo}`).catch((e) => {
        console.warn(`[review-buddy] recent repos: ${e instanceof Error ? e.message : e}`);
      });
      return source;
    },
    run: async (source, label, onProgress, signal, choice) => {
      // Checked again before each run: it may have been updated or removed
      // (throws a "claude" error that says what to do).
      const claude = await claudeCode.ready();
      const [{ query }, { runReview }] = await Promise.all([
        import("@anthropic-ai/claude-agent-sdk"),
        import("../agent/runner.ts"),
      ]);
      // What this run asked for wins over the app's default (US-22).
      const effective = clampChoice(models.catalog.known(), {
        ...(await models.default.get()),
        ...choice,
      });
      const result = await runReview(query, {
        label,
        source,
        systemPrompt: desktopPrompt,
        pathToClaudeCodeExecutable: claude.path,
        clientApp: `review-buddy-desktop/${app.getVersion()}`,
        onProgress,
        signal,
        choice: effective,
      });
      if (!result.ok && result.error && result.errorKind !== "stopped") {
        result.error += `\n(Claude Code ${claude.version}, ${claude.path})`;
      }
      return result;
    },
    log: (line) => console.log(`[review-buddy] review-run ${line}`),
    onEnded: notifyJobEnded,
    // Progress events (US-15): the whole list, to our own page only, at most
    // every 100 ms (a streamed review makes many small steps).
    onChange: atMostEvery(100, () => {
      sendToRenderer(IPC.reviewJobsChanged, jobs.jobs());
    }),
  });
  return jobs;
}
