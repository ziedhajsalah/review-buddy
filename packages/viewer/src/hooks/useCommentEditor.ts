import type { SelectedLineRange } from "@pierre/diffs";
import { useCallback, useEffect, useRef, useState } from "react";
import { type DiffSpan, type LineRange, positionKey, rangeFromSelection } from "../lib/comments.ts";

type Draft = { range: LineRange; text: string };

/**
 * The comment forms open on one file: new ones (by line) and edits (by comment
 * id), and the lines selected for the next one. `spans` is the diff shown.
 */
export function useCommentEditor(spans: DiffSpan[]) {
  // Line comments. The open forms and their text live here, not in the forms:
  // @pierre/diffs keys the annotation slots by index, so a form remounts when
  // a comment is added above it.
  const [selection, setSelection] = useState<SelectedLineRange | null>(null);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({}); // by positionKey
  const [edits, setEdits] = useState<Record<string, string>>({}); // by comment id
  // The form just opened: it takes the focus once.
  const [focusKey, setFocusKey] = useState<string | null>(null);
  useEffect(() => {
    if (focusKey !== null) setFocusKey(null);
  }, [focusKey]);

  // The gutter "+" reports its lines, then selects them. The form names its
  // lines, and a selection would pin the "+" to them: the reviewer could not
  // open a comment on another line. So that selection is dropped.
  const dropSelection = useRef(false);
  // A ref, so the diff options stay the same.
  const spansRef = useRef(spans);
  spansRef.current = spans;
  const openDraft = useCallback((picked: SelectedLineRange) => {
    const range = rangeFromSelection(picked, spansRef.current);
    const key = positionKey(range);
    setDrafts((prev) => ({ ...prev, [key]: { range, text: prev[key]?.text ?? "" } }));
    setSelection(null);
    dropSelection.current = true;
    setFocusKey(`draft:${key}`);
  }, []);
  const onLineSelected = useCallback((range: SelectedLineRange | null) => {
    setSelection(dropSelection.current ? null : range);
    dropSelection.current = false;
  }, []);
  const setDraftText = (key: string, text: string) =>
    setDrafts((prev) => (prev[key] ? { ...prev, [key]: { ...prev[key], text } } : prev));
  const closeDraft = (key: string) => setDrafts(({ [key]: _, ...rest }) => rest);
  const openEdit = (id: string, body: string) => {
    setEdits((prev) => ({ ...prev, [id]: body }));
    setFocusKey(`edit:${id}`);
  };
  const setEditText = (id: string, text: string) => setEdits((prev) => ({ ...prev, [id]: text }));
  const closeEdit = (id: string) => setEdits(({ [id]: _, ...rest }) => rest);

  return {
    selection,
    setSelection,
    onLineSelected,
    drafts,
    openDraft,
    setDraftText,
    closeDraft,
    edits,
    openEdit,
    setEditText,
    closeEdit,
    focusKey,
  };
}

export type CommentEditor = ReturnType<typeof useCommentEditor>;
