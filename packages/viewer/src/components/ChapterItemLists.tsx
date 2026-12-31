/** The sidebar's lists of what is on a chapter's lines; a click opens the line. */
import type {
  FindingAnswer,
  PreviousComment,
  ResolvedChapter,
  ResolvedFinding,
} from "@review-buddy/core/types";
import type { ReactNode } from "react";
import { describeLines, type LineComment, sortComments } from "../lib/comments.ts";
import { DECISION_LABEL, findingLines } from "../lib/findings.ts";
import { distinctMoves, endLines, type MoveMark, markId, otherSide } from "../lib/moves.ts";
import { firstChapterWith } from "../lib/rounds.ts";
import { cn } from "../lib/utils.ts";
import { SeverityTag } from "./Finding.tsx";

function SidebarHeading({ children }: { children: ReactNode }) {
  return (
    <h2 className="mt-6 mb-2 font-mono text-[0.66rem] font-medium uppercase tracking-[0.09em] text-muted-foreground">
      {children}
    </h2>
  );
}

export function FindingList({
  findings,
  answerOf,
  openCount,
  onOpen,
}: {
  findings: readonly ResolvedFinding[];
  answerOf: ReadonlyMap<string, FindingAnswer>;
  /** How many still need an answer; 0 when they cannot be answered. */
  openCount: number;
  onOpen: (finding: ResolvedFinding) => void;
}) {
  return (
    <>
      <SidebarHeading>
        {findings.length} finding{findings.length === 1 ? "" : "s"}
        {openCount > 0 && ` · ${openCount} unanswered`}
      </SidebarHeading>
      <ul className="space-y-0.5">
        {findings.map((f) => {
          const given = answerOf.get(f.id);
          return (
            <li key={f.id}>
              <button
                type="button"
                onClick={() => onOpen(f)}
                title={`${f.path}, ${findingLines(f)}: ${f.title}`}
                className="w-full rounded-md px-2 py-1.5 text-left text-xs transition-colors hover:bg-background"
              >
                <span className="flex items-center gap-1.5">
                  <SeverityTag severity={f.severity} />
                  <span className="truncate font-mono">
                    {f.path.slice(f.path.lastIndexOf("/") + 1)}:{f.line}
                  </span>
                  {given && (
                    <span className="ml-auto shrink-0 text-[0.65rem] text-muted-foreground">
                      {DECISION_LABEL[given.decision]}
                    </span>
                  )}
                </span>
                <span className="mt-0.5 block truncate text-muted-foreground">{f.title}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </>
  );
}

export function MoveList({
  marks,
  onOpen,
}: {
  marks: readonly MoveMark[];
  onOpen: (mark: MoveMark) => void;
}) {
  // A move with both ends in this chapter is one block, listed at each end.
  const movedBlocks = distinctMoves(marks);
  return (
    <>
      <SidebarHeading>
        {movedBlocks} moved block{movedBlocks === 1 ? "" : "s"}
      </SidebarHeading>
      <ul className="space-y-0.5">
        {marks.map((mark) => {
          const here = mark.move[mark.side];
          const there = mark.move[otherSide(mark.side)];
          const verb = mark.move.kind === "copied" ? "copied" : "moved";
          return (
            <li key={markId(mark)}>
              <button
                type="button"
                onClick={() => onOpen(mark)}
                title={`${here.path}, ${endLines(here)}`}
                className="w-full rounded-md px-2 py-1.5 text-left text-xs transition-colors hover:bg-background"
              >
                <span className="block truncate font-mono">
                  {here.path.slice(here.path.lastIndexOf("/") + 1)}:{here.start}
                </span>
                <span className="block truncate text-muted-foreground">
                  {here.lines} line{here.lines === 1 ? "" : "s"} {verb}{" "}
                  {mark.side === "to" ? "from" : "to"}{" "}
                  {there.path.slice(there.path.lastIndexOf("/") + 1)}:{there.start}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </>
  );
}

export function CommentList({
  comments,
  onOpen,
}: {
  comments: readonly LineComment[];
  onOpen: (comment: LineComment) => void;
}) {
  return (
    <>
      <SidebarHeading>
        {comments.length} comment{comments.length === 1 ? "" : "s"}
      </SidebarHeading>
      <ul className="space-y-0.5">
        {comments.map((c) => (
          <li key={c.id}>
            <button
              type="button"
              onClick={() => onOpen(c)}
              title={`${c.path}, ${describeLines(c)}`}
              className="w-full rounded-md px-2 py-1.5 text-left text-xs transition-colors hover:bg-background"
            >
              <span className="block truncate font-mono">
                {c.path.slice(c.path.lastIndexOf("/") + 1)}:{c.line}
              </span>
              <span className="block truncate text-muted-foreground">{c.body}</span>
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}

/**
 * The reviewer's own comments from the last round, read only, with what
 * happened to their lines since. "Lines changed", never "fixed": the tool can
 * see the lines changed; only the reviewer can say the comment was handled.
 */
export function PreviousRoundComments({
  comments,
  lastRound,
  chapters,
  onOpen,
}: {
  comments: readonly PreviousComment[];
  lastRound: number;
  chapters: readonly ResolvedChapter[];
  onOpen: (comment: PreviousComment) => void;
}) {
  return (
    <>
      <SidebarHeading>
        Round {lastRound} · {comments.length} comment{comments.length === 1 ? "" : "s"}
      </SidebarHeading>
      <ul className="space-y-0.5">
        {sortComments(comments).map((c) => {
          // A comment whose file is gone from the diff has nowhere to go.
          const gone = firstChapterWith(chapters, c.path) < 0;
          return (
            <li key={`${c.path}:${c.side}:${c.line}:${c.body}`}>
              <button
                type="button"
                onClick={() => onOpen(c)}
                disabled={gone}
                title={
                  gone
                    ? `${c.path} is no longer in the diff`
                    : `${c.path}, ${describeLines(c)} — open the file`
                }
                className="w-full rounded-md px-2 py-1.5 text-left text-xs transition-colors hover:bg-background disabled:cursor-default disabled:hover:bg-transparent"
              >
                <span className="flex items-center gap-1.5">
                  <span className="truncate font-mono">
                    {c.path.slice(c.path.lastIndexOf("/") + 1)}:{c.line}
                  </span>
                  <span
                    className={cn(
                      "ml-auto shrink-0 text-[0.65rem]",
                      c.status === "lines_changed" ? "text-primary" : "text-muted-foreground",
                    )}
                  >
                    {gone
                      ? "file gone"
                      : c.status === "lines_changed"
                        ? "lines changed since"
                        : "lines not changed"}
                  </span>
                </span>
                <span className="mt-0.5 block truncate text-muted-foreground">{c.body}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </>
  );
}
