import type {
  PostVerdict,
  PullSummary,
  ReviewEffort,
  ReviewJobStatus,
} from "../../../../shared/ipc/index.ts";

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
    /** What it was made with (US-22): the model, and the effort it ran at. */
    providerName?: string;
    model?: string;
    effort?: ReviewEffort;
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
  // A review this run made knows what it ran on from its own job; the list's
  // answer is about the review main had when the page was read.
  const review = done
    ? {
        reviewKey: done.reviewKey!,
        headSha: done.headSha!,
        providerName: done.cached ? done.savedProvider?.providerName : done.providerName,
        model: done.model,
        effort: done.effort,
      }
    : pull.review;
  if (review) {
    state.review = {
      reviewKey: review.reviewKey,
      pr: label,
      current: review.headSha === pull.headSha,
    };
    if (review.providerName) state.review.providerName = review.providerName;
    if (review.model) state.review.model = review.model;
    if (review.effort) state.review.effort = review.effort;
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

/** How the PR relates to the signed-in user: theirs, waiting on their review. */
export interface PullOwnership {
  /** The signed-in user opened it. */
  mine: boolean;
  /** GitHub has a pending review request for the signed-in user. */
  reviewRequested: boolean;
}

/**
 * Whether a PR is the signed-in user's own and whether it waits on their
 * review (US-14). Logins are compared case-insensitively, as GitHub does.
 * With no login known (signed out), a PR is neither.
 */
export function pullOwnership(pull: PullSummary, viewer: string | undefined): PullOwnership {
  const me = viewer?.toLowerCase();
  if (!me) return { mine: false, reviewRequested: false };
  return {
    mine: pull.author.toLowerCase() === me,
    reviewRequested: pull.requestedReviewers.some((login) => login.toLowerCase() === me),
  };
}

/** "+120 −30 · 5 files". */
export function sizeText(size: PullSummary["size"]): string {
  if (!size) return "";
  const files = `${size.changedFiles} file${size.changedFiles === 1 ? "" : "s"}`;
  return `+${size.additions} −${size.deletions} · ${files}`;
}
