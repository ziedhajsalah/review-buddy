import desktopPrompt from "@review-buddy/core/prompts/review-desktop.md?raw";
import { IPC } from "../../shared/ipc/index.ts";
import { type ProviderRegistry, ReviewJobs } from "../agent/index.ts";
import { type GitHubAuth, type GitHubRepos, openGitHubPr, type PrClones } from "../github/index.ts";
import type { ReviewStore } from "../reviews/index.ts";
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

/** Open PRs with the app login. The queue runs the selected provider on cache misses. */
export function createReviewJobs(
  store: ReviewStore,
  github: GitHubAuth,
  repos: GitHubRepos,
  providers: ProviderRegistry,
  clones: PrClones,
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
    providers,
    systemPrompt: desktopPrompt,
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
