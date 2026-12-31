import type { FindingAnswer, ResolvedChapter, ResolvedFinding } from "@review-buddy/core/types";
import type { LineComment } from "../lib/comments.ts";
import { openFindings } from "../lib/findings.ts";
import type { ChapterProgress } from "../lib/progress.ts";
import { changedFileCount } from "../lib/rounds.ts";
import { cn } from "../lib/utils.ts";
import { DiffStat } from "./DiffStat.tsx";
import { Markdown } from "./Markdown.tsx";
import { RiskBadge } from "./RiskBadge.tsx";

/** The overview's chapters, each with how far the reviewer is in it. */
export function ChapterList({
  chapters,
  progress,
  changed,
  comments,
  findings,
  answers,
  onOpen,
}: {
  chapters: readonly ResolvedChapter[];
  /** One per chapter, in the same order. */
  progress: readonly ChapterProgress[];
  /** Paths changed since the last round; null on a first round. */
  changed: ReadonlySet<string> | null;
  comments: readonly LineComment[];
  findings: readonly ResolvedFinding[];
  /** Omit when findings cannot be answered: "unanswered" means nothing then. */
  answers?: readonly FindingAnswer[];
  onOpen: (position: number) => void;
}) {
  const completedCount = progress.filter((p) => p.complete).length;
  return (
    <>
      <h2 className="mt-10 mb-3 flex items-center gap-3 font-mono text-[0.66rem] font-medium uppercase tracking-[0.09em] text-muted-foreground">
        <span>
          {chapters.length} chapter{chapters.length === 1 ? "" : "s"}
          {completedCount > 0 && ` · ${completedCount} of ${chapters.length} complete`}
        </span>
        <span aria-hidden className="h-px flex-1 bg-border" />
      </h2>
      <ol className="space-y-3">
        {chapters.map((ch, i) => {
          const own = findings.filter((f) => f.chapterIndex === ch.index);
          return (
            <li key={ch.index}>
              <ChapterCard
                chapter={ch}
                progress={progress[i]}
                changedCount={changed ? changedFileCount(ch, changed) : undefined}
                commentCount={comments.filter((c) => c.chapterIndex === ch.index).length}
                findingCount={own.length}
                openCount={answers ? openFindings(own, answers).length : 0}
                onOpen={() => onOpen(i)}
              />
            </li>
          );
        })}
      </ol>
    </>
  );
}

function ChapterCard({
  chapter: ch,
  progress,
  changedCount,
  commentCount,
  findingCount,
  openCount,
  onOpen,
}: {
  chapter: ResolvedChapter;
  progress?: ChapterProgress;
  /** Files changed since the last round; undefined on a first round. */
  changedCount?: number;
  commentCount: number;
  findingCount: number;
  /** Findings with no answer yet. */
  openCount: number;
  onOpen: () => void;
}) {
  const { viewedCount, complete } = progress ?? { viewedCount: 0, complete: false };
  return (
    <button
      type="button"
      onClick={onOpen}
      className="w-full rounded-xl border border-border bg-card p-4 pb-3.5 text-left transition hover:border-primary/40 hover:shadow-sm"
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          {/* The chapter numeral is the editorial anchor: serif, in
                        the accent, dimmed once the chapter is complete. */}
          <span
            className={cn(
              "font-serif text-2xl leading-none",
              complete ? "text-muted-foreground" : "text-primary",
            )}
          >
            {String(ch.index).padStart(2, "0")}
          </span>
          <RiskBadge risk={ch.risk} />
          {complete && <span aria-hidden>✓</span>}
        </div>
        <div className="flex items-center gap-3 whitespace-nowrap">
          <DiffStat additions={ch.additions} deletions={ch.deletions} />
          <span className="text-xs text-muted-foreground">
            {ch.fileCount} file{ch.fileCount === 1 ? "" : "s"}
          </span>
          {viewedCount > 0 && ch.fileCount > 0 && (
            <span className="text-xs text-muted-foreground">
              {viewedCount}/{ch.fileCount} viewed
            </span>
          )}
          {changedCount !== undefined && ch.fileCount > 0 && (
            <span
              className={cn("text-xs", changedCount > 0 ? "text-primary" : "text-muted-foreground")}
              title={`${changedCount} of ${ch.fileCount} files changed since last round`}
            >
              {changedCount} of {ch.fileCount} changed
            </span>
          )}
          {findingCount > 0 && (
            <span className="text-xs text-muted-foreground">
              {findingCount} finding{findingCount === 1 ? "" : "s"}
              {openCount > 0 && ` · ${openCount} unanswered`}
            </span>
          )}
          {commentCount > 0 && (
            <span className="text-xs text-muted-foreground">
              {commentCount} comment{commentCount === 1 ? "" : "s"}
            </span>
          )}
        </div>
      </div>
      {/* A span, not a heading: the card is a <button>, whose content
                    model is phrasing only. */}
      <span
        className={cn(
          "mt-2.5 block font-serif text-[1.4rem] font-normal leading-tight tracking-[-0.01em]",
          complete && "text-muted-foreground",
        )}
      >
        {ch.title}
      </span>
      <p className="mt-1.5 line-clamp-2 text-sm text-muted-foreground">
        <Markdown value={ch.description} variant="inline" className="inline" />
      </p>
      {viewedCount > 0 && ch.fileCount > 0 && (
        <div
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={ch.fileCount}
          aria-valuenow={viewedCount}
          aria-label={`${ch.title}: ${viewedCount} of ${ch.fileCount} files viewed`}
          className="mt-3 h-0.5 w-full overflow-hidden rounded-full bg-muted"
        >
          <div
            className="h-full rounded-full bg-primary"
            style={{ width: `${(viewedCount / ch.fileCount) * 100}%` }}
          />
        </div>
      )}
    </button>
  );
}
