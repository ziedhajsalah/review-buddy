import type {
  PreviousComment,
  ResolvedChapter,
  ResolvedFinding,
  ResolvedReview,
} from "@review-buddy/core/types";
import type { ChapterFeedback } from "../hooks/useChapterFeedback.ts";
import type { ChapterFiles } from "../hooks/useChapterFiles.ts";
import type { LineComment } from "../lib/comments.ts";
import type { MoveMark } from "../lib/moves.ts";
import { ChapterFileList } from "./ChapterFileList.tsx";
import { CommentList, FindingList, MoveList, PreviousRoundComments } from "./ChapterItemLists.tsx";
import { DiffStat } from "./DiffStat.tsx";
import { Markdown } from "./Markdown.tsx";
import { RiskBadge } from "./RiskBadge.tsx";

/** The left pane of a chapter: what it is about, its risk, its files, and what is on their lines. */
export function ChapterSidebar({
  review,
  chapter,
  list,
  changed,
  viewed,
  anyExpanded,
  onToggleAllCollapsed,
  onFile,
  feedback,
  roundtrip,
  moveMarks,
  onOpenComment,
  onOpenFinding,
  onOpenMove,
  onOpenPreviousComment,
}: {
  review: ResolvedReview;
  chapter: ResolvedChapter;
  list: ChapterFiles;
  /** Paths changed since the last round; null on a first round. */
  changed: ReadonlySet<string> | null;
  viewed: ReadonlySet<string>;
  anyExpanded: boolean;
  onToggleAllCollapsed: () => void;
  /** A file was picked: show it. */
  onFile: (path: string) => void;
  feedback: ChapterFeedback;
  roundtrip: boolean;
  moveMarks: readonly MoveMark[];
  onOpenComment: (comment: LineComment) => void;
  onOpenFinding: (finding: ResolvedFinding) => void;
  onOpenMove: (mark: MoveMark) => void;
  onOpenPreviousComment: (comment: PreviousComment) => void;
}) {
  const { round } = review;
  const { findings, openHere, chapterComments } = feedback;
  return (
    <aside className="w-80 shrink-0 overflow-y-auto border-r border-border bg-card px-5 py-5">
      {/* The chapter spine: an oversized serif numeral beside the title,
              so a chapter reads as a chapter and not as a filter result. The
              "Chapter N of M" counter stays in the top bar, where it was. */}
      <div className="flex items-start gap-3">
        <span aria-hidden className="font-serif text-5xl leading-[0.85] text-muted-foreground">
          {chapter.index}
        </span>
        <h1 className="font-serif text-[1.65rem] font-normal leading-tight tracking-[-0.01em]">
          {chapter.title}
        </h1>
      </div>
      <div className="mt-3.5 mb-2 flex items-center gap-2">
        <RiskBadge risk={chapter.risk} />
        <DiffStat additions={chapter.additions} deletions={chapter.deletions} />
      </div>
      <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
        <span className="font-semibold text-foreground">Risk: </span>
        <Markdown value={chapter.risk_reason} variant="inline" className="inline" />
      </p>
      <div className="mt-3 text-sm">
        <Markdown value={chapter.description} />
      </div>

      <ChapterFileList
        chapter={chapter}
        list={list}
        changed={changed}
        lastRound={round && round.number - 1}
        viewed={viewed}
        anyExpanded={anyExpanded}
        onToggleAllCollapsed={onToggleAllCollapsed}
        onFile={onFile}
      />
      {findings.length > 0 && (
        <FindingList
          findings={findings}
          answerOf={feedback.answerOf}
          openCount={roundtrip ? openHere.length : 0}
          onOpen={onOpenFinding}
        />
      )}
      {moveMarks.length > 0 && <MoveList marks={moveMarks} onOpen={onOpenMove} />}
      {chapterComments.length > 0 && (
        <CommentList comments={chapterComments} onOpen={onOpenComment} />
      )}
      {round && round.previousComments.length > 0 && (
        <PreviousRoundComments
          comments={round.previousComments}
          lastRound={round.number - 1}
          chapters={review.chapters}
          onOpen={onOpenPreviousComment}
        />
      )}
    </aside>
  );
}
