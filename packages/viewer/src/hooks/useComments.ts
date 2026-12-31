/** This review's line comments, kept in the browser (what they are: lib/comments.ts). */
import { useCallback, useMemo } from "react";
import { useReviewApi } from "../api/review-api.tsx";
import { isComment, type LineComment, type NewLineComment } from "../lib/comments.ts";
import { reviewStorageKey } from "./chapterFileSet.ts";
import { parseStored, usePersistedState } from "./usePersistedState.ts";

const commentsKey = (reviewKey: string) => reviewStorageKey("comments", reviewKey);

const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

/** This review's comments, read once (the overview, the Done check). */
export function readComments(reviewKey: string): LineComment[] {
  try {
    return parseStored<unknown[]>(localStorage.getItem(commentsKey(reviewKey)), []).filter(
      isComment,
    );
  } catch {
    return [];
  }
}

/** This review's comments, with stable add / edit / remove callbacks. */
export function useComments() {
  const [stored, setStored] = usePersistedState<unknown[]>(
    commentsKey(useReviewApi().reviewKey),
    [],
    "local",
  );
  const comments = useMemo(() => stored.filter(isComment), [stored]);
  const add = useCallback(
    (comment: NewLineComment) => setStored((prev) => [...prev, { ...comment, id: newId() }]),
    [setStored],
  );
  const edit = useCallback(
    (id: string, body: string) =>
      setStored((prev) => prev.map((c) => (isComment(c) && c.id === id ? { ...c, body } : c))),
    [setStored],
  );
  const remove = useCallback(
    (id: string) => setStored((prev) => prev.filter((c) => !(isComment(c) && c.id === id))),
    [setStored],
  );
  return { comments, add, edit, remove };
}
