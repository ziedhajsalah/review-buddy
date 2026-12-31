/**
 * The viewer's side of rounds (plan 020): carrying viewed marks across a
 * re-review, and reporting them back so the next round can do the same.
 *
 * Why this is needed at all: the plugin serves each submission on a new
 * ephemeral port, and a new port is a new origin with its own empty
 * localStorage. The marks cannot survive in the browser, so they travel —
 * out with the verdict (`DoneResult.viewed`), back in on the review
 * (`ResolvedReview.round.viewedPaths`), and are written into this round's
 * storage once, before the screens first read it.
 */
import type { ResolvedChapter, ResolvedReview } from "@review-buddy/core/types";
import { chapterPathSet } from "./chapterPathSet.ts";

/**
 * Paths viewed over the whole review. A file can be in two chapters with
 * different hunks, so it counts as viewed only when every chapter that showed
 * it was marked — half a file read is not a file read.
 */
export function fullyViewedPaths(
  chapters: readonly ResolvedChapter[],
  viewedEntries: readonly string[],
): string[] {
  const seen = new Map<string, { shown: number; viewed: number }>();
  for (const chapter of chapters) {
    const viewed = chapterPathSet(viewedEntries, chapter.index);
    for (const file of chapter.files) {
      const count = seen.get(file.path) ?? { shown: 0, viewed: 0 };
      count.shown++;
      if (viewed.has(file.path)) count.viewed++;
      seen.set(file.path, count);
    }
  }
  return [...seen].filter(([, c]) => c.shown === c.viewed).map(([path]) => path);
}

/**
 * The paths that changed since the last round, or `null` on a first round —
 * where "changed since last round" means nothing and nothing is marked.
 */
export function changedSinceLastRound(review: ResolvedReview): ReadonlySet<string> | null {
  return review.round ? new Set(review.round.changedPaths) : null;
}

/** How many of a chapter's files changed since the last round. */
export function changedFileCount(
  chapter: Pick<ResolvedChapter, "files">,
  changed: ReadonlySet<string>,
): number {
  return chapter.files.filter((f) => changed.has(f.path)).length;
}

/**
 * The position of the first chapter that shows `path`, or -1. A comment from
 * the last round names the chapter it was written in, but the agent may have
 * grouped its chapters differently since: the path is what still holds.
 */
export function firstChapterWith(chapters: readonly ResolvedChapter[], path: string): number {
  return chapters.findIndex((ch) => ch.files.some((f) => f.path === path));
}

/**
 * Many rounds mean the approach is the problem, not the lines: from this
 * round on, the viewer suggests a conversation instead of another round. The
 * skill caps the agent at 3 re-submits, so round 4 is the last one it sends.
 */
export const MANY_ROUNDS = 4;
