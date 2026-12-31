import type { ReviewDataSource } from "@review-buddy/core/source";
import type { ResolvedReview } from "@review-buddy/core/types";
import type { ModelChoice, ReviewEffort, ReviewErrorKind } from "../../shared/ipc/index.ts";
import { PrTooLargeError } from "../github/index.ts";
import type { AgentProvider, Binary } from "./provider.ts";
import { createReviewTools, type ReviewProgress } from "./review-tools.ts";

export type { ReviewProgress } from "./review-tools.ts";

export interface ReviewRunOptions {
  /** `owner/repo#123`. */
  label: string;
  source: ReviewDataSource;
  /** The desktop prompt (packages/core/prompts/review-desktop.md). */
  systemPrompt: string;
  onProgress?: (progress: ReviewProgress) => void;
  /** Stops the run (the app quits, or the user starts another). */
  signal?: AbortSignal;
  timeoutMs?: number;
  choice?: ModelChoice;
}

/** The base time a review gets. */
export const DEFAULT_TIMEOUT_MS = 15 * 60_000;

/**
 * More thinking takes longer, not more turns: a review at xhigh or max on a
 * big PR does not fit the time a default one needs.
 */
export function timeoutFor(effort: ReviewEffort | undefined, base = DEFAULT_TIMEOUT_MS): number {
  switch (effort) {
    case "high":
      return Math.round(base * 1.5);
    case "xhigh":
    case "max":
      return base * 2;
    default:
      return base;
  }
}

export interface ReviewRunResult {
  ok: boolean;
  review?: ResolvedReview;
  /** Resolution notes of the review shown. */
  warnings: string[];
  /** How many submissions passed validation (the last one is shown). */
  submissions: number;
  model?: string;
  effort?: ReviewEffort;
  turns?: number;
  costUsd?: number;
  durationMs: number;
  error?: string;
  /** Set when there is no review: what failed. */
  errorKind?: ReviewErrorKind;
  /** No run: a saved review of this PR head was opened (US-16). */
  cached?: boolean;
}

/** One review, including preparation and recovery, for every provider. */
export async function runReview(
  provider: AgentProvider,
  options: ReviewRunOptions,
): Promise<ReviewRunResult> {
  const started = Date.now();
  const progress = options.onProgress ?? (() => {});
  const result: ReviewRunResult = {
    ok: false,
    warnings: [],
    submissions: 0,
    durationMs: 0,
    ...(options.choice?.effort ? { effort: options.choice.effort } : {}),
  };
  const abortController = new AbortController();
  const abort = () => abortController.abort();
  options.signal?.addEventListener("abort", abort);
  if (options.signal?.aborted) abort();
  const timer = setTimeout(abort, timeoutFor(options.choice?.effort, options.timeoutMs));
  let tools: ReturnType<typeof createReviewTools> | undefined;
  let binary: Binary | undefined;
  try {
    abortController.signal.throwIfAborted();
    // Read the PR first: a PR too large for the API fails here, before any tokens.
    progress({ phase: "github", step: `Loading ${options.label} from GitHub` });
    let pr: Awaited<ReturnType<ReviewDataSource["pr"]>>;
    let diff: string;
    try {
      [pr, diff] = await Promise.all([options.source.pr(), options.source.diff()]);
    } catch (e) {
      result.errorKind = e instanceof PrTooLargeError ? "too-large" : "github";
      throw e;
    }
    abortController.signal.throwIfAborted();
    binary = await provider.ready();
    abortController.signal.throwIfAborted();
    tools = createReviewTools({
      label: options.label,
      pr,
      diff,
      fileContent: (path, side) => options.source.fileContent(path, side),
      generatedBy: () => result.model || provider.id,
      onProgress: progress,
    });
    progress({ phase: "reading", step: `Starting ${provider.name}` });
    const outcome = await provider.runReview({
      binary,
      choice: options.choice,
      tools: tools.definitions,
      systemPrompt: options.systemPrompt,
      abortController,
      onProgress: progress,
      onModel(model) {
        result.model = model;
        progress({
          phase: "reading",
          model,
          step: `${provider.name} is reading the PR (${model})`,
        });
      },
      prompt:
        `Review pull request ${options.label}: "${pr.title}". ` +
        "Start with get_pr_diff, and finish by calling submit_review.",
    });
    abortController.signal.throwIfAborted();
    Object.assign(result, outcome);
  } catch (e) {
    if (abortController.signal.aborted) {
      const stopped = options.signal?.aborted === true;
      result.error = stopped ? "stopped" : "timed out";
      result.errorKind = stopped ? "stopped" : "agent";
    } else {
      result.error = e instanceof Error ? e.message : String(e);
      result.errorKind ??= "provider";
    }
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener("abort", abort);
  }

  // The last submission counts, even when the run ended badly afterwards
  // (out of turns, for example): it passed validation and resolution.
  const latest = tools?.latest();
  if (latest) {
    Object.assign(result, {
      ok: true,
      review: latest.review,
      warnings: latest.warnings,
      submissions: latest.number,
    });
    result.errorKind = undefined;
  } else {
    result.error ??= `${provider.name} finished without submitting a review.`;
    result.errorKind ??= "agent";
    if (binary && result.errorKind !== "stopped") {
      result.error += `\n(${provider.name} ${binary.version}, ${binary.path})`;
    }
  }
  result.durationMs = Date.now() - started;
  return result;
}
