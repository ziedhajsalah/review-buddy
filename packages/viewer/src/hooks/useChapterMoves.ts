import type { ResolvedReview } from "@review-buddy/core/types";
import { useMemo } from "react";
import { chapterMoveMarks, type MoveMark } from "../lib/moves.ts";

/** The ends of moved blocks one chapter shows, and the same by file. */
export function useChapterMoves(moves: ResolvedReview["moves"], chapterIndex: number) {
  const moveMarks = useMemo(() => chapterMoveMarks(moves, chapterIndex), [moves, chapterIndex]);
  const movesByPath = useMemo(() => {
    const byPath = new Map<string, MoveMark[]>();
    for (const mark of moveMarks) {
      const path = mark.move[mark.side].path;
      byPath.set(path, [...(byPath.get(path) ?? []), mark]);
    }
    return byPath;
  }, [moveMarks]);
  return { moveMarks, movesByPath };
}
