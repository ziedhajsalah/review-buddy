import type { DiffLineAnnotation } from "@pierre/diffs";
import { FileDiff, PatchDiff } from "@pierre/diffs/react";
import type {
  DisplaySettings,
  FindingAnswer,
  FindingDecision,
  ResolvedFile,
  ResolvedFinding,
} from "@review-buddy/core/types";
import { memo, useMemo, useRef } from "react";
import { useCommentEditor } from "../hooks/useCommentEditor.ts";
import { useExpandedFile } from "../hooks/useExpandedFile.ts";
import {
  type CommentSide,
  chapterDiffSpans,
  fullDiffSpans,
  type LineComment,
  type LineRange,
  positionKey,
  toAnnotationSide,
} from "../lib/comments.ts";
import { toDiffOptions } from "../lib/displaySettings.ts";
import { answersById } from "../lib/findings.ts";
import { type MoveMark, markPosition } from "../lib/moves.ts";
import { fileToPatch } from "../lib/patch.ts";
import { cn } from "../lib/utils.ts";
import { FileCardHeader } from "./FileCardHeader.tsx";
import { FindingCard } from "./Finding.tsx";
import { LineThread } from "./LineThread.tsx";
import { Card, CardContent } from "./ui/card.tsx";

const NO_COMMENTS: readonly LineComment[] = [];
const NO_FINDINGS: readonly ResolvedFinding[] = [];
const NO_ANSWERS: readonly FindingAnswer[] = [];
const NO_MOVES: readonly MoveMark[] = [];

/** The annotation for a positionKey ("new:12"); its metadata is the key. */
function annotationAt(key: string): DiffLineAnnotation<string> {
  const [side, line] = key.split(":");
  return {
    side: toAnnotationSide(side as CommentSide),
    lineNumber: Number(line),
    metadata: key,
  };
}

// Memoized on purpose: ChapterReview mounts one card per file and re-renders on
// every filter keystroke / viewed toggle. Without memo, one keystroke re-renders
// every card (and re-queues worker highlights). memo only works while its props
// stay referentially stable — in particular `onViewedChange` and `onSetCollapsed`
// must be passed as stable callbacks (they take the path so the parent can hand
// over `handleViewedChange` / `setCollapsed` directly rather than allocating a
// per-render arrow). Do not re-wrap them in closures. The same goes for the
// comment callbacks.
export const FileDiffCard = memo(function FileDiffCard({
  file,
  settings,
  viewed,
  collapsed,
  focused = false,
  changedSinceRound,
  comments = NO_COMMENTS,
  findings = NO_FINDINGS,
  answers = NO_ANSWERS,
  moves = NO_MOVES,
  onViewedChange,
  onSetCollapsed,
  onAddComment,
  onEditComment,
  onDeleteComment,
  onAnswerFinding,
  onClearFindingAnswer,
  onOpenMove,
}: {
  file: ResolvedFile;
  settings: DisplaySettings;
  viewed: boolean;
  collapsed: boolean;
  focused?: boolean;
  /**
   * The previous round's number when this file's diff changed since then
   * (plan 020): the card says so. Omit on a first round, or when unchanged.
   */
  changedSinceRound?: number;
  /** This file's comments in this chapter. */
  comments?: readonly LineComment[];
  /** This file's findings in this chapter. */
  findings?: readonly ResolvedFinding[];
  /** The whole review's answers — the card picks out its findings'. */
  answers?: readonly FindingAnswer[];
  /** The ends of moved blocks this file shows in this chapter. */
  moves?: readonly MoveMark[];
  onViewedChange: (path: string, checked: boolean) => void;
  onSetCollapsed: (path: string, value: boolean) => void;
  onAddComment: (path: string, range: LineRange, body: string) => void;
  onEditComment: (id: string, body: string) => void;
  onDeleteComment: (id: string) => void;
  /** Omit ⇒ the findings are read only (round-trip off). */
  onAnswerFinding?: (id: string, decision: FindingDecision, reason?: string) => void;
  onClearFindingAnswer?: (id: string) => void;
  /** Jump to the other end of a move. Must be stable, like the others. */
  onOpenMove?: (mark: MoveMark) => void;
}) {
  const { expanded, expandedDiff, expandLoading, expandNotice, toggleExpand } =
    useExpandedFile(file);
  // Once mounted, hide — don't unmount — on collapse (unmount re-queues worker
  // highlights on re-expand). Initial-collapsed cards stay unmounted until first expand.
  const bodyMounted = useRef(!collapsed);
  if (!collapsed) bodyMounted.current = true;

  // The diff shown, to order a range across sides: the chapter's hunks, or in
  // the full-file view the whole file's changes (also the ones other chapters
  // show).
  const spans = useMemo(
    () => (expanded && expandedDiff ? fullDiffSpans(expandedDiff) : chapterDiffSpans(file.hunks)),
    [expanded, expandedDiff, file.hunks],
  );
  const editor = useCommentEditor(spans);
  const { selection, setSelection, drafts, openDraft, onLineSelected } = editor;

  const patch = useMemo(() => fileToPatch(file), [file]);
  const options = useMemo(
    () => ({
      ...toDiffOptions<string>(settings),
      // The gutter "+" opens a comment on its line, or on the lines dragged
      // over; line numbers select lines (shift-click: a range) for it.
      enableGutterUtility: true,
      enableLineSelection: true,
      onGutterUtilityClick: openDraft,
      onLineSelectionStart: setSelection,
      onLineSelectionChange: setSelection,
      onLineSelected,
    }),
    [settings, openDraft, onLineSelected, setSelection],
  );
  const expandedOptions = useMemo(() => ({ ...options, expandUnchanged: true }), [options]);

  const commentsAt = useMemo(() => {
    const at = new Map<string, LineComment[]>();
    for (const c of comments) {
      const key = positionKey(c);
      at.set(key, [...(at.get(key) ?? []), c]);
    }
    return at;
  }, [comments]);
  // Findings on a line the diff shows go under it; the others are listed
  // under the file header.
  const { findingsAt, outside } = useMemo(() => {
    const at = new Map<string, ResolvedFinding[]>();
    const rest: ResolvedFinding[] = [];
    for (const f of findings) {
      if (f.outsideDiff) {
        rest.push(f);
        continue;
      }
      const key = positionKey(f);
      at.set(key, [...(at.get(key) ?? []), f]);
    }
    return { findingsAt: at, outside: rest };
  }, [findings]);
  const answerOf = useMemo(() => answersById(answers), [answers]);
  // A moved block's note goes under its last line.
  const movesAt = useMemo(() => {
    const at = new Map<string, MoveMark[]>();
    for (const mark of moves) {
      const key = positionKey(markPosition(mark));
      at.set(key, [...(at.get(key) ?? []), mark]);
    }
    return at;
  }, [moves]);
  // A new annotation array makes @pierre/diffs render the whole file again, so
  // it changes only when the lines with something under them change — not
  // when a comment is edited or a form typed in.
  const positions = [
    ...new Set([
      ...movesAt.keys(),
      ...findingsAt.keys(),
      ...commentsAt.keys(),
      ...Object.keys(drafts),
    ]),
  ]
    .sort()
    .join(" ");
  const lineAnnotations = useMemo(
    () => (positions === "" ? [] : positions.split(" ").map(annotationAt)),
    [positions],
  );

  const renderAnnotation = ({ metadata: key }: DiffLineAnnotation<string>) => (
    // Keyed by line, so a slot that moves to another line gets a new thread.
    <LineThread
      key={key}
      position={key}
      moves={movesAt.get(key)}
      findings={findingsAt.get(key)}
      comments={commentsAt.get(key)}
      answerOf={answerOf}
      editor={editor}
      onAdd={(range, body) => onAddComment(file.path, range, body)}
      onEdit={onEditComment}
      onDelete={onDeleteComment}
      onAnswerFinding={onAnswerFinding}
      onClearFindingAnswer={onClearFindingAnswer}
      onOpenMove={onOpenMove}
    />
  );

  return (
    <Card
      data-focused={focused || undefined}
      className={cn(
        // overflow-clip, not -hidden: hidden makes the card a scroll container,
        // and the sticky header would stick inside it (that is, never).
        "gap-0 overflow-clip py-0",
        viewed && "opacity-60",
        focused && "ring-2 ring-primary ring-offset-1",
      )}
    >
      <FileCardHeader
        file={file}
        viewed={viewed}
        collapsed={collapsed}
        changedSinceRound={changedSinceRound}
        moves={moves}
        expanded={expanded}
        expandLoading={expandLoading}
        onToggleExpand={toggleExpand}
        onViewedChange={onViewedChange}
        onSetCollapsed={onSetCollapsed}
      />

      {bodyMounted.current && (
        <div hidden={collapsed}>
          {outside.length > 0 && (
            <section
              aria-label="Findings outside the diff"
              className="flex flex-col gap-2 border-b border-border px-3 py-2 text-sm"
            >
              <h3 className="text-xs text-muted-foreground">
                {outside.length === 1
                  ? "1 finding on a line this diff does not show"
                  : `${outside.length} findings on lines this diff does not show`}
              </h3>
              {outside.map((f) => (
                <FindingCard
                  key={f.id}
                  finding={f}
                  answer={answerOf.get(f.id)}
                  onAnswer={onAnswerFinding}
                  onClearAnswer={onClearFindingAnswer}
                />
              ))}
            </section>
          )}
          {file.binary ? (
            <CardContent className="p-4 text-sm text-muted-foreground">
              Binary file — content not shown.
            </CardContent>
          ) : (
            <>
              {expandNotice && (
                <p className="px-3 py-2 text-xs text-muted-foreground">{expandNotice}</p>
              )}
              <div className="overflow-x-auto text-[13px]">
                {expanded && expandedDiff ? (
                  <FileDiff
                    fileDiff={expandedDiff}
                    options={expandedOptions}
                    lineAnnotations={lineAnnotations}
                    renderAnnotation={renderAnnotation}
                    selectedLines={selection}
                  />
                ) : (
                  <PatchDiff
                    patch={patch}
                    options={options}
                    lineAnnotations={lineAnnotations}
                    renderAnnotation={renderAnnotation}
                    selectedLines={selection}
                  />
                )}
              </div>
            </>
          )}
        </div>
      )}
    </Card>
  );
});
