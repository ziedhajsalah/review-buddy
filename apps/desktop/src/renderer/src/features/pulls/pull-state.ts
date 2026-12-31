import type { PostVerdict, PullSummary, ReviewJobStatus } from "../../../../shared/ipc/index.ts";

/** What the app has for one PR: a job in progress, a review, a failure. */
export interface PullRowState {
  /** Queued or running. */
  job?: ReviewJobStatus;
  /**
   * The newest review; `current` if it is for the PR's head now; `doneAt` if
   * the reviewer pressed Done on it (US-17); `posted` if it went to GitHub.
   */
  review?: {
    reviewKey: string;
    pr: string;
    current: boolean;
    doneAt?: string;
    /** The verdict last posted to GitHub (US-20). */
    posted?: PostVerdict;
  };
  /** The newest job failed (not stopped), and none is in progress. */
  failed?: string;
}

/** Joins a PR with the app's jobs (live) and main's newest review (from the list). */
export function pullState(repo: string, pull: PullSummary, jobs: ReviewJobStatus[]): PullRowState {
  const label = `${repo}#${pull.number}`;
  const mine = jobs.filter((j) => j.pr.toLowerCase() === label.toLowerCase());
  const state: PullRowState = {};
  const active = mine.find((j) => j.state === "queued" || j.state === "running");
  if (active) state.job = active;
  // Jobs are oldest first, and a finished job is newer than the list's answer.
  const done = mine.filter((j) => j.state === "done" && j.reviewKey && j.headSha).at(-1);
  const review = done ? { reviewKey: done.reviewKey!, headSha: done.headSha! } : pull.review;
  if (review) {
    state.review = {
      reviewKey: review.reviewKey,
      pr: label,
      current: review.headSha === pull.headSha,
    };
    // Done and posted are known from the list (main), for that same review.
    if (pull.review?.reviewKey === review.reviewKey) {
      if (pull.review.doneAt) state.review.doneAt = pull.review.doneAt;
      if (pull.review.posted) state.review.posted = pull.review.posted;
    }
  }
  const last = mine.filter((j) => j.state === "done" || j.state === "failed").at(-1);
  if (!active && last?.state === "failed" && last.error !== "Stopped.") {
    state.failed = last.error ?? "The review failed.";
  }
  return state;
}

/** "+120 −30 · 5 files". */
export function sizeText(size: PullSummary["size"]): string {
  if (!size) return "";
  const files = `${size.changedFiles} file${size.changedFiles === 1 ? "" : "s"}`;
  return `+${size.additions} −${size.deletions} · ${files}`;
}
