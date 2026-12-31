import { IPC } from "../../shared/ipc/index.ts";
import type { ReviewJobs } from "../agent/index.ts";
import type { PrClones, ReviewPosting } from "../github/index.ts";
import { parseDoneResult, type ReviewStore } from "../reviews/index.ts";
import { handle } from "./handle.ts";

/** Answers the preload's review calls. */
export function registerReviewIpc(
  store: ReviewStore,
  jobs: ReviewJobs,
  clones: PrClones,
  posting: ReviewPosting,
  isTrusted: (url: string) => boolean,
): void {
  handle(IPC.getReview, isTrusted, (reviewKey) => store.getReview(reviewKey));
  handle(IPC.getFileContent, isTrusted, (reviewKey, path, side) =>
    store.getFileContent(reviewKey, path, side),
  );
  handle(IPC.getConfig, isTrusted, () => ({ roundtrip: false }));
  handle(IPC.done, isTrusted, async (reviewKey, result) => {
    const { verdict } = parseDoneResult(result);
    // Marked finished, and kept with the saved review (US-17). Posting it to
    // GitHub is a separate, confirmed step (US-20: IPC.postReview).
    await store.markDone(reviewKey); // unknown review → error
    console.log(`[review-buddy] review ${String(reviewKey)} done${verdict ? `: ${verdict}` : ""}`);
  });
  handle(IPC.startReview, isTrusted, (pr, options) => jobs.start(pr, options));
  handle(IPC.stopReview, isTrusted, (id) => jobs.stop(id));
  handle(IPC.reviewJobs, isTrusted, () => jobs.jobs());
  handle(IPC.savedReviews, isTrusted, () => store.saved());
  handle(IPC.deleteSavedReview, isTrusted, async (reviewKey) => {
    await store.delete(reviewKey);
    jobs.forgetReview(reviewKey);
    return store.saved();
  });
  handle(IPC.deleteAllSavedReviews, isTrusted, async () => {
    await store.deleteAll();
    jobs.forgetReview();
    return store.saved();
  });
  // Local copies of repositories (US-19); the renderer names one by owner/repo.
  handle(IPC.clones, isTrusted, () => clones.list());
  handle(IPC.deleteClone, isTrusted, (repo) => clones.delete(repo));
  handle(IPC.deleteAllClones, isTrusted, () => clones.deleteAll());
  // Posting to GitHub (US-20): only reviews main has, with checked arguments.
  handle(IPC.postReview, isTrusted, (reviewKey, request) => posting.post(reviewKey, request));
  handle(IPC.postedReview, isTrusted, (reviewKey) => store.posted(reviewKey));
}
