import type { ResolvedReview } from "@review-buddy/core/types";

/**
 * The chapter and diff path of the review focus file, or null when the diff
 * does not have it. The agent may write `./a.ts` or `a.ts:42` (a line) for a
 * file the diff calls `a.ts`, and may name a renamed file by its old path.
 */
export function findFocusFile(
  chapters: ResolvedReview["chapters"],
  file: string,
): { position: number; path: string } | null {
  const path = file
    .trim()
    .replace(/^\.\//, "")
    .replace(/:\d+(?:-\d+)?$/, "");
  for (const [position, ch] of chapters.entries()) {
    const found = ch.files.find((f) => f.path === path || f.old_path === path);
    if (found) return { position, path: found.path };
  }
  return null;
}
