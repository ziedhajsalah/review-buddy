import type { ResolvedChapter, ResolvedReview } from "@review-buddy/core/types";
import { useCallback, useMemo, useRef, useState } from "react";
import { useReviewApi } from "../api/review-api.tsx";
import { useCollapsedFiles, useViewedFiles } from "../hooks/chapterFileSet.ts";
import { useChapterFeedback } from "../hooks/useChapterFeedback.ts";
import { useChapterFiles } from "../hooks/useChapterFiles.ts";
import { type OpenedItem, useChapterJumps } from "../hooks/useChapterJumps.ts";
import { useChapterMoves } from "../hooks/useChapterMoves.ts";
import { useChapterShortcuts } from "../hooks/useChapterShortcuts.ts";
import { useDisplaySettings } from "../hooks/useDisplaySettings.ts";
import { useFileFocus } from "../hooks/useFileFocus.ts";
import { useRoundtrip } from "../hooks/useRoundtrip.ts";
import { useSubmitReview } from "../hooks/useSubmitReview.ts";
import { codeFontStyle } from "../lib/appearance.ts";
import { chapterToMarkdown } from "../lib/reviewMarkdown.ts";
import { changedSinceLastRound } from "../lib/rounds.ts";
import { ChapterSidebar } from "./ChapterSidebar.tsx";
import { CopyMarkdownButton, type CopyMarkdownHandle } from "./CopyMarkdownButton.tsx";
import { DisplaySettingsBar } from "./DisplaySettingsBar.tsx";
import { FileDiffCard } from "./FileDiffCard.tsx";
import { NoFiles } from "./NoFiles.tsx";
import { ReviewActions } from "./ReviewActions.tsx";
import { ReviewSubmitted } from "./ReviewSubmitted.tsx";
import { RoundBadge } from "./Round.tsx";
import { ShortcutsDialog } from "./ShortcutsDialog.tsx";
import { Button } from "./ui/button.tsx";

export function ChapterReview({
  review,
  position,
  openFile,
  openMove: openMoveId,
  requestNote,
  onNavigate,
  onExit,
  markedDone,
  onMarkedDone,
  onSubmitted,
}: {
  review: ResolvedReview;
  position: number;
  /** Focus this file and scroll to it when the chapter opens (if it has it). */
  openFile?: string;
  /**
   * Scroll to this end of a moved block when the chapter opens (a `markId`,
   * "m1-to"): the other end's "Show where it is now" in another chapter.
   */
  openMove?: string;
  /**
   * Open the request-changes note with this text (an open question the
   * reviewer raised from the overview). Shown only with round-trip on.
   */
  requestNote?: string;
  /**
   * `file`: open the chapter at that file (a comment from the last round).
   * `move`: open it at that end of a moved block instead.
   */
  onNavigate: (position: number, file?: string, move?: string) => void;
  onExit: () => void;
  /**
   * afterDone "keep": the review was marked done. Kept by the parent, so it
   * outlives this chapter (back to the overview, another chapter).
   */
  markedDone?: boolean;
  onMarkedDone?: () => void;
  /** afterDone "close": the review was submitted; the parent may keep it. */
  onSubmitted?: () => void;
}) {
  const chapter = review.chapters[position];
  if (!chapter) {
    return <div className="p-10">No chapters to review.</div>;
  }
  return (
    <ChapterReviewBody
      review={review}
      position={position}
      openFile={openFile}
      openMove={openMoveId}
      requestNote={requestNote}
      onNavigate={onNavigate}
      onExit={onExit}
      chapter={chapter}
      markedDone={markedDone}
      onMarkedDone={onMarkedDone}
      onSubmitted={onSubmitted}
    />
  );
}

function ChapterReviewBody({
  review,
  position,
  openFile,
  openMove: openMoveId,
  requestNote,
  onNavigate,
  onExit,
  chapter,
  markedDone: parentDone = false,
  onMarkedDone,
  onSubmitted,
}: {
  review: ResolvedReview;
  position: number;
  openFile?: string;
  openMove?: string;
  requestNote?: string;
  onNavigate: (position: number, file?: string, move?: string) => void;
  onExit: () => void;
  chapter: ResolvedChapter;
  markedDone?: boolean;
  onMarkedDone?: () => void;
  onSubmitted?: () => void;
}) {
  const [settings, updateSettings] = useDisplaySettings();
  const chapters = review.chapters;
  const chapterIndex = chapter.index;
  const [viewed, setViewed] = useViewedFiles(chapterIndex);
  const [collapsed, setCollapsed] = useCollapsedFiles(chapterIndex);
  // Product rule: marking a file viewed collapses it (and unmarking expands it) —
  // kept here, not in the card, so the card stays pure presentation.
  const handleViewedChange = useCallback(
    (path: string, checked: boolean) => {
      setViewed(path, checked);
      setCollapsed(path, checked);
    },
    [setViewed, setCollapsed],
  );
  const api = useReviewApi();
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  // Like the shortcuts dialog, the theme & font popover pauses shortcuts while
  // open, so keys pressed in it don't also act on files or chapters.
  const [appearanceOpen, setAppearanceOpen] = useState(false);
  const submission = useSubmitReview(api, {
    onMarkedDone,
    onSubmitted,
  });
  const { submitted, doneHere } = submission;
  const markedDone = parentDone || doneHere;
  const roundtrip = useRoundtrip();
  // Rounds (plan 020): on a re-review, the files the agent changed since the
  // last round.
  const round = review.round;
  const lastRound = round ? round.number - 1 : undefined;
  const changed = useMemo(() => changedSinceLastRound(review), [review]);
  const feedback = useChapterFeedback(review.findings, chapterIndex);
  const { findings, answers, openHere } = feedback;
  const { moveMarks, movesByPath } = useChapterMoves(review.moves, chapterIndex);
  const [opened, setOpened] = useState<OpenedItem | null>(null);
  const diffScrollRef = useRef<HTMLDivElement>(null);
  const copyRef = useRef<CopyMarkdownHandle>(null);

  const fileList = useChapterFiles({
    chapter,
    changed,
    viewed,
    // The file the focus link opened stays shown, viewed or unchanged or not;
    // so does the file of the comment or finding opened from the list.
    keep: [openFile, opened?.path],
  });
  const { files } = fileList;
  const filePaths = files.map((f) => f.path);
  const { focusedPath, focusedPathRef, focus, move } = useFileFocus(
    filePaths,
    chapter.files.map((f) => f.path),
  );
  const prev = chapters[position - 1];
  const next = chapters[position + 1];
  const shortcutsActive = !submitted && !shortcutsOpen && !appearanceOpen;
  const { font, fontSize, ligatures } = settings;
  const fontStyle = useMemo(
    () => codeFontStyle({ font, fontSize, ligatures }),
    [font, fontSize, ligatures],
  );

  const scrollToFile = (path: string) => {
    document
      .querySelector(`[data-file-path="${CSS.escape(path)}"]`)
      ?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const jumps = useChapterJumps({
    chapter,
    chapters,
    list: fileList,
    opened,
    setOpened,
    scrollerRef: diffScrollRef,
    focus,
    setCollapsed,
    openFile,
    openMoveId,
    moveMarks,
    openFindings: openHere,
    onNavigate,
  });

  // Collapse all files of the chapter (also ones the filter hides), or expand
  // all when none is open.
  const anyExpanded = chapter.files.some((f) => !collapsed.has(f.path));
  const toggleAllCollapsed = () => {
    for (const f of chapter.files) setCollapsed(f.path, anyExpanded);
  };

  useChapterShortcuts({
    shortcutsActive,
    onShowShortcuts: () => setShortcutsOpen(true),
    onCopyMarkdown: () => copyRef.current?.copy(),
    hasOpenFindings: roundtrip && openHere.length > 0,
    onNextFinding: () => jumps.stepFinding(1),
    onPrevFinding: () => jumps.stepFinding(-1),
    hasNext: !!next,
    hasPrev: !!prev,
    onNextChapter: () => onNavigate(position + 1),
    onPrevChapter: () => onNavigate(position - 1),
    onExit,
    focusedPathRef,
    focus,
    move,
    scrollToFile,
    isCollapsed: (path) => collapsed.has(path),
    setCollapsed,
    onToggleAllCollapsed: toggleAllCollapsed,
    isViewed: (path) => viewed.has(path),
    onViewedChange: handleViewedChange,
  });

  if (submitted) return <ReviewSubmitted />;

  return (
    <div className="flex h-full flex-col">
      {/* Top bar */}
      <header className="flex items-center justify-between gap-3 border-b border-border px-4 py-2.5">
        <Button variant="ghost" size="sm" onClick={onExit} className="text-muted-foreground">
          ← Overview
        </Button>
        <div className="flex items-center gap-3 text-sm">
          <Button
            variant="outline"
            size="sm"
            onClick={() => prev && onNavigate(position - 1)}
            disabled={!prev}
            title="←"
          >
            ← Prev
          </Button>
          <span className="font-mono text-xs text-muted-foreground">
            Chapter {position + 1} of {chapters.length}
          </span>
          {round && <RoundBadge round={round.number} />}
          <Button
            variant="outline"
            size="sm"
            onClick={() => next && onNavigate(position + 1)}
            disabled={!next}
            title="→"
          >
            Next →
          </Button>
        </div>
        <ReviewActions
          review={review}
          comments={feedback.allComments}
          answers={answers}
          roundtrip={roundtrip}
          requestNote={requestNote}
          markedDone={markedDone}
          submission={submission}
        >
          <CopyMarkdownButton
            ref={copyRef}
            text={() => chapterToMarkdown(chapter, 2, feedback.chapterComments, findings, answers)}
            aria-label="Copy chapter as Markdown"
            title="Copy chapter as Markdown (c)"
            label="copy"
            variant="ghost"
          />
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={() => setShortcutsOpen(true)}
            title="Keyboard shortcuts (?)"
            aria-label="Keyboard shortcuts"
          >
            ?
          </Button>
        </ReviewActions>
      </header>

      {/* Split pane */}
      <div className="flex min-h-0 flex-1">
        <ChapterSidebar
          review={review}
          chapter={chapter}
          list={fileList}
          changed={changed}
          viewed={viewed}
          anyExpanded={anyExpanded}
          onToggleAllCollapsed={toggleAllCollapsed}
          onFile={(path) => {
            focus(path);
            scrollToFile(path);
          }}
          feedback={feedback}
          roundtrip={roundtrip}
          moveMarks={moveMarks}
          onOpenComment={jumps.openComment}
          onOpenFinding={jumps.openFinding}
          onOpenMove={jumps.openMove}
          onOpenPreviousComment={jumps.openPreviousComment}
        />

        {/* Right diff pane */}
        <div className="flex min-w-0 flex-1 flex-col" style={fontStyle}>
          <DisplaySettingsBar
            settings={settings}
            update={updateSettings}
            appearanceOpen={appearanceOpen}
            onAppearanceOpenChange={setAppearanceOpen}
          />
          {/* Padding on the inner list, not the scroller: a sticky file header
              sticks inside the scroller's padding, so diff lines would show
              in the gap above it. */}
          <div ref={diffScrollRef} className="min-h-0 flex-1 overflow-y-auto">
            <div className="flex w-full flex-col gap-4 p-4">
              {files.map((f) => (
                <div key={f.path} data-file-path={f.path}>
                  <FileDiffCard
                    file={f}
                    settings={settings}
                    viewed={viewed.has(f.path)}
                    collapsed={collapsed.has(f.path)}
                    focused={focusedPath === f.path}
                    changedSinceRound={changed?.has(f.path) ? lastRound : undefined}
                    // Stable refs (useCallback in chapterFileSet / handleViewedChange)
                    // — pass them directly rather than re-wrapping in per-render
                    // arrow closures, which is what keeps FileDiffCard's memo alive.
                    // The card supplies the path.
                    onViewedChange={handleViewedChange}
                    onSetCollapsed={setCollapsed}
                    comments={feedback.commentsByPath.get(f.path)}
                    findings={feedback.findingsByPath.get(f.path)}
                    answers={answers}
                    moves={movesByPath.get(f.path)}
                    onOpenMove={jumps.openOtherEnd}
                    onAddComment={feedback.addComment}
                    onEditComment={feedback.editComment}
                    onDeleteComment={feedback.removeComment}
                    // Answering a finding sends it to the agent, so it needs
                    // round-trip; without it the cards stay read only.
                    onAnswerFinding={roundtrip ? feedback.answerFinding : undefined}
                    onClearFindingAnswer={roundtrip ? feedback.clearAnswer : undefined}
                  />
                </div>
              ))}
              {files.length === 0 && <NoFiles list={fileList} lastRound={lastRound} />}
            </div>
          </div>
        </div>
      </div>

      <ShortcutsDialog open={shortcutsOpen} onOpenChange={setShortcutsOpen} surface="chapter" />
    </div>
  );
}
