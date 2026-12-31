/** The agent reviews in progress (US-12, US-14, US-15). */
import type { ProviderSnapshot } from "./agent.ts";
import type { ModelChoice, ReviewEffort } from "./models.ts";

/**
 * Where a review is (US-15), in order: reading the PR from GitHub, the agent
 * starting and reading the diff and files, the agent writing the chapters, and
 * the app checking the chapters' anchors against the diff.
 */
export type ReviewPhase = "github" | "reading" | "writing" | "checking";

/**
 * Why a review failed (US-15): "github" (GitHub could not give the PR),
 * "too-large" (GitHub sends no diff for a PR this large), "provider" (the agent
 * could not run: login, account, rate limit, service), "agent" (the agent ran
 * but submitted no review), "stopped" (the user stopped it).
 */
export type ReviewErrorKind = "github" | "too-large" | "provider" | "agent" | "stopped";

/**
 * One agent review of a PR (US-12, US-14, US-15), as the renderer sees it.
 * Main runs a few at a time, in the order they were started, and sends the
 * whole list on every change (`onJobs`).
 */
export interface ReviewJobStatus extends ProviderSnapshot {
  /** Cached reviews may have been written by another provider. */
  cached?: boolean;
  savedProvider?: ProviderSnapshot;
  /** 1, 2, … in start order; also remounts the viewer per job. */
  id: number;
  /** `owner/repo#123`. */
  pr: string;
  state: "queued" | "running" | "done" | "failed";
  /** The PR head the review is for, once the PR is open. */
  headSha?: string;
  /** Set when done: the review to load with getReview. */
  reviewKey?: string;
  /** Set while running: where it is. */
  phase?: ReviewPhase;
  /** What the agent did so far, oldest first (the last few). */
  steps: string[];
  /** When it started running, and when it ended (ms since the epoch). */
  startedAt?: number;
  endedAt?: number;
  /** Resolution notes of the review shown: places its anchors did not match. */
  notes?: string[];
  /** The model and effort this job was started with (absent: the default). */
  requested?: ModelChoice;
  /** The model the agent actually ran, as soon as it says so. */
  model?: string;
  /** The effort it really ran at (the default and any clamping applied). */
  effort?: ReviewEffort;
  error?: string;
  errorKind?: ReviewErrorKind;
}

/** Starting, stopping and following agent reviews. */
export interface ReviewJobsBridge {
  /**
   * Queues a review of a PR ("owner/repo#123" or its URL); it starts when a
   * slot is free. Rejects a PR that is already queued or running. Also the
   * "Try again" of a failed review. A saved review of the PR's current head
   * is used at once, without the agent, unless `fresh` (US-16).
   */
  start(pr: string, options?: { fresh?: boolean } & ModelChoice): Promise<ReviewJobStatus>;
  /** Stops a running job, or takes a queued one out of the queue. */
  stop(id: number): Promise<ReviewJobStatus[]>;
  /** Queued and running jobs, and the last finished ones, oldest first. */
  jobs(): Promise<ReviewJobStatus[]>;
  /** Calls `listener` with the job list on every change; returns "unsubscribe". */
  onJobs(listener: (jobs: ReviewJobStatus[]) => void): () => void;
  /**
   * Calls `listener` with an ended job when the user clicks its notification;
   * returns "unsubscribe".
   */
  onOpenJob(listener: (job: ReviewJobStatus) => void): () => void;
}
