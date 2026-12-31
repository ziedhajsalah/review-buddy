import type { ResolvedReview } from "@review-buddy/core/types";
import { reviewStorageKey } from "./chapterFileSet.ts";

/**
 * Mark the files the agent has not touched since the reviewer last saw them,
 * so a re-review starts where the last one left off.
 *
 * Called once per loaded review, before the screens mount and read the key.
 * It only ever seeds: if this round already has viewed state — the reviewer
 * reloaded the page — that state is theirs and stands untouched.
 *
 * Returns the paths it marked (for tests and for a caller that wants to say
 * so); an empty list when there was nothing to carry over.
 */
export function seedViewedFromRound(review: ResolvedReview, reviewKey: string): string[] {
  const carried = review.round?.viewedPaths ?? [];
  if (carried.length === 0) return [];
  const key = reviewStorageKey("viewed", reviewKey);
  try {
    if (localStorage.getItem(key) !== null) return [];
    const paths = new Set(carried);
    const entries: string[] = [];
    const marked = new Set<string>();
    for (const chapter of review.chapters) {
      for (const file of chapter.files) {
        if (!paths.has(file.path)) continue;
        entries.push(`${chapter.index}:${file.path}`);
        marked.add(file.path);
      }
    }
    if (entries.length > 0) localStorage.setItem(key, JSON.stringify(entries));
    return [...marked];
  } catch {
    // Storage unavailable (private mode): the review opens with nothing marked,
    // which is the old behaviour and not worth failing over.
    return [];
  }
}
