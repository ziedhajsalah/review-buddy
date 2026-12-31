import type { ResolvedReview } from "@review-buddy/core/types";
import { useMemo, useRef, useState } from "react";
import { useReviewApi } from "../api/review-api.tsx";
import { readViewedEntries } from "../hooks/chapterFileSet.ts";
import { readComments } from "../hooks/useComments.ts";
import { useFindingAnswers } from "../hooks/useFindingAnswers.ts";
import { useRoundtrip } from "../hooks/useRoundtrip.ts";
import { useShortcuts } from "../hooks/useShortcuts.ts";
import { movesSummary } from "../lib/moves.ts";
import { progressByChapter } from "../lib/progress.ts";
import { raiseQuestionNote } from "../lib/raiseQuestion.ts";
import { reviewToMarkdown } from "../lib/reviewMarkdown.ts";
import { changedSinceLastRound } from "../lib/rounds.ts";
import { ChapterList } from "./ChapterList.tsx";
import { CopyMarkdownButton, type CopyMarkdownHandle } from "./CopyMarkdownButton.tsx";
import { Evidence } from "./Evidence.tsx";
import { OpenQuestions } from "./OpenQuestions.tsx";
import { OverviewFindings } from "./OverviewFindings.tsx";
import { OverviewHeader } from "./OverviewHeader.tsx";
import { Prologue } from "./Prologue.tsx";
import { ResolutionNotes } from "./ResolutionNotes.tsx";
import { RoundSummary } from "./Round.tsx";
import { ShortcutsDialog } from "./ShortcutsDialog.tsx";
import { Button } from "./ui/button.tsx";

export function Overview({
  review,
  onBeginReview,
  onRaiseQuestion,
}: {
  review: ResolvedReview;
  /** `file`: open the chapter at that file (the review focus). */
  onBeginReview: (position: number, file?: string) => void;
  /**
   * Open the chapter with the request-changes note started with `note` (an
   * open question raised with the agent). Without it, or with round-trip
   * off, the questions are shown without the button.
   */
  onRaiseQuestion?: (position: number, note: string) => void;
}) {
  const { prologue, chapters, warnings } = review;
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const { reviewKey } = useReviewApi();
  const [viewedEntries] = useState(() => readViewedEntries(reviewKey));
  const [comments] = useState(() => readComments(reviewKey));
  const { answers, answer, clearAnswer } = useFindingAnswers();
  const copyRef = useRef<CopyMarkdownHandle>(null);
  const changed = useMemo(() => changedSinceLastRound(review), [review]);

  const chapterProgress = useMemo(
    () => progressByChapter(chapters, viewedEntries),
    [chapters, viewedEntries],
  );
  // Once the reviewer has viewed a file, "Begin review" continues at the first
  // chapter that is not complete (-1: nothing viewed yet, or all complete).
  const resumeAt = chapterProgress.some((p) => p.viewedCount > 0)
    ? chapters.findIndex((ch, i) => ch.fileCount > 0 && !chapterProgress[i]?.complete)
    : -1;
  const startAt = Math.max(resumeAt, 0);
  const questions = prologue.open_questions ?? [];
  const findings = review.findings ?? [];
  const moves = movesSummary(review.moves);
  // Raising a question and answering a finding both need round-trip: they go
  // to the agent.
  const roundtrip = useRoundtrip(questions.length > 0 || findings.length > 0);
  const canRaise = roundtrip && !!onRaiseQuestion && chapters.length > 0;

  useShortcuts({
    SHOW_SHORTCUTS: {
      handler: () => setShortcutsOpen(true),
      enabled: !shortcutsOpen,
    },
    BEGIN_REVIEW: {
      handler: () => {
        if (chapters.length > 0) onBeginReview(startAt);
      },
      enabled: !shortcutsOpen && chapters.length > 0,
    },
    COPY_MARKDOWN: {
      handler: () => copyRef.current?.copy(),
      enabled: !shortcutsOpen,
    },
  });

  return (
    <div className="mx-auto max-w-3xl px-6 py-10">
      <OverviewHeader review={review}>
        <CopyMarkdownButton
          ref={copyRef}
          text={() => reviewToMarkdown(review, readComments(reviewKey), answers)}
          aria-label="Copy review as Markdown"
          title="Copy review as Markdown (c)"
          label="copy"
          variant="ghost"
        />
        <Button
          variant="ghost"
          size="icon-sm"
          onClick={() => setShortcutsOpen(true)}
          title="Keyboard shortcuts (?)"
          aria-label="Keyboard shortcuts"
          className="shrink-0 text-muted-foreground"
        >
          ?
        </Button>
      </OverviewHeader>

      {warnings.length > 0 && <ResolutionNotes warnings={warnings} />}

      {review.round && <RoundSummary round={review.round} />}

      {questions.length > 0 && (
        <OpenQuestions
          questions={questions}
          onRaise={
            canRaise ? (q) => onRaiseQuestion?.(startAt, raiseQuestionNote(q.question)) : undefined
          }
        />
      )}

      <Prologue review={review} onOpenFile={onBeginReview} />

      <Evidence review={review} />

      {findings.length > 0 && (
        <OverviewFindings
          findings={findings}
          answers={answers}
          onAnswer={roundtrip ? answer : undefined}
          onClearAnswer={roundtrip ? clearAnswer : undefined}
        />
      )}

      {moves !== "" && (
        <p className="mt-6 text-sm text-muted-foreground">
          <span className="font-medium text-foreground">{moves}.</span> Moved code is marked in the
          diff, with a link to its other place. Each mark says if the lines are identical.
        </p>
      )}

      <ChapterList
        chapters={chapters}
        progress={chapterProgress}
        changed={changed}
        comments={comments}
        findings={findings}
        answers={roundtrip ? answers : undefined}
        onOpen={onBeginReview}
      />

      <Button
        onClick={() => onBeginReview(startAt)}
        disabled={chapters.length === 0}
        size="lg"
        className="mt-8"
      >
        {resumeAt >= 0 ? `Continue with chapter ${chapters[resumeAt]?.index} →` : "Begin review →"}
      </Button>

      <ShortcutsDialog open={shortcutsOpen} onOpenChange={setShortcutsOpen} surface="overview" />
    </div>
  );
}
