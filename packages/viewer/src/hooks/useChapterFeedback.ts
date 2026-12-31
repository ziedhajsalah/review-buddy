import type { ResolvedFinding, ResolvedReview } from "@review-buddy/core/types";
import { useCallback, useMemo } from "react";
import { type LineComment, type LineRange, sortComments } from "../lib/comments.ts";
import { answersById, chapterFindings, openFindings } from "../lib/findings.ts";
import { useComments } from "./useComments.ts";
import { useFindingAnswers } from "./useFindingAnswers.ts";

/**
 * One chapter's line comments and findings, by file too, with the reviewer's
 * answers. The maps and callbacks keep their identity until their data
 * changes: FileDiffCard is memoized.
 */
export function useChapterFeedback(
  reviewFindings: ResolvedReview["findings"],
  chapterIndex: number,
) {
  const {
    comments: allComments,
    add: addComment,
    edit: editComment,
    remove: removeComment,
  } = useComments();
  const chapterComments = useMemo(
    () => sortComments(allComments.filter((c) => c.chapterIndex === chapterIndex)),
    [allComments, chapterIndex],
  );
  const commentsByPath = useMemo(() => {
    const byPath = new Map<string, LineComment[]>();
    for (const c of chapterComments) byPath.set(c.path, [...(byPath.get(c.path) ?? []), c]);
    return byPath;
  }, [chapterComments]);
  const handleAddComment = useCallback(
    (path: string, range: LineRange, body: string) =>
      addComment({ ...range, chapterIndex, path, body }),
    [addComment, chapterIndex],
  );
  const findings = useMemo(
    () => chapterFindings(reviewFindings, chapterIndex),
    [reviewFindings, chapterIndex],
  );
  const { answers, answer: answerFinding, clearAnswer } = useFindingAnswers();
  const answerOf = useMemo(() => answersById(answers), [answers]);
  // The chapter's findings with no answer, in the order they are listed: what
  // n / p walk through, and what Done asks about.
  const openHere = useMemo(() => openFindings(findings, answers), [findings, answers]);
  const findingsByPath = useMemo(() => {
    const byPath = new Map<string, ResolvedFinding[]>();
    for (const f of findings) byPath.set(f.path, [...(byPath.get(f.path) ?? []), f]);
    return byPath;
  }, [findings]);

  return {
    /** The whole review's comments: they are sent with the verdict. */
    allComments,
    chapterComments,
    commentsByPath,
    addComment: handleAddComment,
    editComment,
    removeComment,
    findings,
    findingsByPath,
    answers,
    answerOf,
    openHere,
    answerFinding,
    clearAnswer,
  };
}

export type ChapterFeedback = ReturnType<typeof useChapterFeedback>;
