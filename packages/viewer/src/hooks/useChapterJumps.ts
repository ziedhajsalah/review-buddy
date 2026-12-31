import type { PreviousComment, ResolvedChapter, ResolvedFinding } from "@review-buddy/core/types";
import { type RefObject, useCallback, useEffect, useRef } from "react";
import type { LineComment } from "../lib/comments.ts";
import { keepFileInView, keepInView } from "../lib/keepFileInView.ts";
import { type MoveMark, markId, otherSide } from "../lib/moves.ts";
import { firstChapterWith } from "../lib/rounds.ts";
import type { ChapterFiles } from "./useChapterFiles.ts";

/**
 * A comment or finding opened from the sidebar list: its file, the selector
 * of its card, and the finding's id when it is one — `n` / `p` step from it,
 * and two findings' ids can share a prefix (`f-1234`, `f-1234-2`), so the
 * selector is no way to tell which one is open. A new object each time, so
 * opening the same one again scrolls to it again.
 */
export interface OpenedItem {
  path: string;
  selector: string;
  findingId?: string;
  /** Where it lands in the pane: a file at the top, a line in the middle. */
  block?: ScrollLogicalPosition;
}

/**
 * Everything that takes the reviewer to a place in the diff pane: opening the
 * chapter at a file or a moved block, and a click on a comment, a finding or a
 * move. The order of the effects matters: a new chapter resets first, then the
 * place to open wins.
 */
export function useChapterJumps({
  chapter,
  chapters,
  list: { matching, filter, setFilter },
  opened,
  setOpened,
  scrollerRef,
  focus,
  setCollapsed,
  openFile,
  openMoveId,
  moveMarks,
  openFindings,
  onNavigate,
}: {
  chapter: ResolvedChapter;
  chapters: readonly ResolvedChapter[];
  list: ChapterFiles;
  opened: OpenedItem | null;
  setOpened: (item: OpenedItem | null) => void;
  /** The diff pane. */
  scrollerRef: RefObject<HTMLDivElement | null>;
  focus: (path: string | null) => void;
  setCollapsed: (path: string, collapsed: boolean) => void;
  openFile?: string;
  openMoveId?: string;
  moveMarks: readonly MoveMark[];
  /** The chapter's findings with no answer, in the order `stepFinding` walks. */
  openFindings: readonly ResolvedFinding[];
  onNavigate: (position: number, file?: string, move?: string) => void;
}) {
  const chapterIndex = chapter.index;

  // biome-ignore lint/correctness/useExhaustiveDependencies: reset scroll/filter when navigating chapters
  useEffect(() => {
    scrollerRef.current?.scrollTo({ top: 0 });
    setFilter("");
    setOpened(null);
  }, [chapterIndex]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: reset focus when chapter or filter changes
  useEffect(() => {
    focus(null);
  }, [chapterIndex, filter]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: only when the chapter or the file to open changes
  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!openFile || !scroller || !chapter.files.some((f) => f.path === openFile)) return;
    focus(openFile);
    setCollapsed(openFile, false); // also when viewed: the link is there to show its diff
    return keepFileInView(scroller, openFile);
  }, [chapterIndex, openFile]);

  const openItem = (path: string, selector: string, findingId?: string) => {
    if (!matching.some((f) => f.path === path)) setFilter("");
    setOpened({ path, selector, findingId });
  };
  const openComment = (comment: LineComment) =>
    openItem(comment.path, `[data-comment-id="${CSS.escape(comment.id)}"]`);
  const openFinding = (finding: ResolvedFinding) =>
    openItem(finding.path, `[data-finding-id="${CSS.escape(finding.id)}"]`, finding.id);
  // A comment from the last round: its file here when this chapter has it,
  // else the first chapter that does. Its chapter number is last round's, and
  // the agent may have grouped the chapters differently since.
  const openPreviousComment = (comment: PreviousComment) => {
    if (chapter.files.some((f) => f.path === comment.path)) {
      setOpened({
        path: comment.path,
        selector: `[data-file-path="${CSS.escape(comment.path)}"]`,
        block: "start",
      });
      if (!matching.some((f) => f.path === comment.path)) setFilter("");
      return;
    }
    const at = firstChapterWith(chapters, comment.path);
    if (at >= 0) onNavigate(at, comment.path);
  };
  const openMove = (mark: MoveMark) =>
    openItem(mark.move[mark.side].path, `[data-move-id="${CSS.escape(markId(mark))}"]`);
  // The other end of a move: in this chapter, scroll to its note; in another
  // one, open that chapter at the note (not at the file's header: the block
  // can be hundreds of lines down).
  const openOtherEnd = (mark: MoveMark) => {
    const other: MoveMark = { move: mark.move, side: otherSide(mark.side) };
    const end = other.move[other.side];
    if (end.chapterIndex === chapterIndex) {
      openMove(other);
      return;
    }
    const target = chapters.findIndex((ch) => ch.index === end.chapterIndex);
    if (target !== -1) onNavigate(target, undefined, markId(other));
  };
  // FileDiffCard is memoized: it gets one callback for the whole chapter.
  const openOtherEndRef = useRef(openOtherEnd);
  openOtherEndRef.current = openOtherEnd;
  const handleOpenMove = useCallback((mark: MoveMark) => openOtherEndRef.current(mark), []);
  // The chapter was opened at one end of a move. After the chapter-change
  // effect above (it clears `opened`), so this one wins.
  // biome-ignore lint/correctness/useExhaustiveDependencies: only when the chapter or the move to open changes
  useEffect(() => {
    const mark = openMoveId && moveMarks.find((m) => markId(m) === openMoveId);
    if (mark) openMove(mark);
  }, [chapterIndex, openMoveId]);
  // After the filter reset above (its effect clears the focus), so the
  // comment's file keeps it.
  // biome-ignore lint/correctness/useExhaustiveDependencies: only when an item is opened from the list
  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!opened || !scroller) return;
    focus(opened.path);
    setCollapsed(opened.path, false);
    return keepInView(scroller, opened.selector, opened.block ?? "center");
  }, [opened]);

  // n / p: the next (or previous) finding with no answer, from the one last
  // opened. Only with round-trip, where "unanswered" means anything.
  const stepFinding = (delta: 1 | -1) => {
    if (openFindings.length === 0) return;
    const at = openFindings.findIndex((f) => f.id === opened?.findingId);
    const next = at === -1 ? (delta === 1 ? 0 : openFindings.length - 1) : at + delta;
    const target = openFindings[(next + openFindings.length) % openFindings.length];
    if (target) openFinding(target);
  };

  return {
    openComment,
    openFinding,
    openPreviousComment,
    openMove,
    /** Stable: FileDiffCard is memoized. */
    openOtherEnd: handleOpenMove,
    stepFinding,
  };
}
