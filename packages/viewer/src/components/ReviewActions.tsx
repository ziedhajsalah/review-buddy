import type { FindingAnswer, ResolvedReview } from "@review-buddy/core/types";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { useReviewApi } from "../api/review-api.tsx";
import { readViewedEntries } from "../hooks/chapterFileSet.ts";
import type { ReviewSubmission } from "../hooks/useSubmitReview.ts";
import { commentsToMarkdown, type LineComment, toReviewComments } from "../lib/comments.ts";
import { answersToSend, openFindings } from "../lib/findings.ts";
import { reviewProgress } from "../lib/progress.ts";
import { fullyViewedPaths } from "../lib/rounds.ts";
import { CopyMarkdownButton } from "./CopyMarkdownButton.tsx";
import { Button } from "./ui/button.tsx";

/**
 * How a review ends: Done (which asks first when something is unfinished) and,
 * with round-trip on, "Request changes" with a note. `children`: more buttons,
 * before these.
 */
export function ReviewActions({
  review,
  comments,
  answers,
  roundtrip,
  requestNote,
  markedDone,
  submission: { submit, submitting, submitError },
  children,
}: {
  review: ResolvedReview;
  /** The whole review's comments. */
  comments: readonly LineComment[];
  answers: readonly FindingAnswer[];
  roundtrip: boolean;
  /** Open the request-changes note with this text. */
  requestNote?: string;
  markedDone: boolean;
  submission: ReviewSubmission;
  children?: ReactNode;
}) {
  const api = useReviewApi();
  const [requesting, setRequesting] = useState(false); // textarea open
  const [summary, setSummary] = useState("");
  // Done with files not marked viewed, or with comments it would drop: the
  // counts, while the check is shown.
  const [unfinished, setUnfinished] = useState<{
    viewed: number;
    total: number;
    comments: number;
    /** Important findings, anywhere in the review, with no answer. */
    important: number;
  } | null>(null);

  // A question raised from the overview starts the request-changes note, with
  // the caret after it once the note is shown (round-trip config is async).
  const focusNote = useRef(false);
  useEffect(() => {
    if (!requestNote) return;
    setUnfinished(null);
    setSummary(requestNote);
    setRequesting(true);
    focusNote.current = true;
  }, [requestNote]);
  const noteRef = useCallback((el: HTMLTextAreaElement | null) => {
    if (!el || !focusNote.current) return;
    focusNote.current = false;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }, []);

  // With round-trip on, the comments and the answers to the findings go to the
  // agent with the verdict.
  const sentFeedback = () => {
    const sendable = answersToSend(review.findings, answers);
    // The viewed marks go with the verdict so the next round can carry them
    // over: a new port means a new, empty localStorage (lib/rounds.ts).
    const viewedPaths = fullyViewedPaths(review.chapters, readViewedEntries(api.reviewKey));
    return {
      ...(comments.length > 0 ? { comments: toReviewComments(comments) } : {}),
      ...(sendable.length > 0 ? { findings: sendable } : {}),
      ...(viewedPaths.length > 0 ? { viewed: viewedPaths } : {}),
    };
  };
  const finish = () => {
    setUnfinished(null);
    void submit(roundtrip ? { verdict: "approve", ...sentFeedback() } : undefined);
  };
  // Done asks first while files are not marked viewed (over the whole review),
  // while an important finding has no answer, and when it would drop comments:
  // without round-trip, the plugin's Done ends the review and clears them
  // without sending them. It only asks — blocking a merge is the project's
  // policy, not ours.
  const done = () => {
    const progress = reviewProgress(review.chapters, readViewedEntries(api.reviewKey));
    const dropped = api.afterDone === "keep" || roundtrip ? 0 : comments.length;
    const important = roundtrip
      ? openFindings(review.findings, answers).filter((f) => f.severity === "important").length
      : 0;
    if (progress.viewed >= progress.total && dropped === 0 && important === 0) return finish();
    setRequesting(false);
    setUnfinished({ ...progress, comments: dropped, important });
  };
  const requestChanges = () => submit({ verdict: "request_changes", summary, ...sentFeedback() });

  return (
    <div className="relative flex flex-col items-end gap-1">
      <div className="flex items-center gap-2">
        {children}
        {roundtrip && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setUnfinished(null);
              setRequesting((v) => !v);
            }}
            disabled={submitting}
            className="text-[var(--color-risk-high)]"
          >
            Request changes
          </Button>
        )}
        <Button
          size="sm"
          onClick={done}
          disabled={submitting || markedDone}
          title={
            !roundtrip
              ? undefined
              : comments.length > 0 || answers.length > 0
                ? "Approve, and send your comments and answers to the agent"
                : "Approve"
          }
        >
          {submitting ? "Submitting…" : markedDone ? "Done ✓" : "Done"}
        </Button>
      </div>
      {/* Floats over the diff pane, so asking does not move the page. */}
      {unfinished && (
        <div className="absolute top-full right-0 z-20 mt-1.5 flex w-72 flex-col gap-2 rounded-md border border-border bg-card p-2.5 text-sm shadow-md">
          <p>
            {unfinished.viewed < unfinished.total &&
              `Viewed ${unfinished.viewed} of ${unfinished.total} file${unfinished.total === 1 ? "" : "s"}. `}
            {unfinished.important === 1 && "1 important finding has no answer. "}
            {unfinished.important > 1 &&
              `${unfinished.important} important findings have no answer. `}
            {unfinished.comments === 1 && "Done does not send your comment, and clears it. "}
            {unfinished.comments > 1 &&
              `Done does not send your ${unfinished.comments} comments, and clears them. `}
            Finish anyway?
          </p>
          <div className="flex flex-wrap justify-end gap-2">
            {unfinished.comments > 0 && (
              <CopyMarkdownButton
                text={() => commentsToMarkdown(comments)}
                aria-label="Copy all comments as Markdown"
                label={unfinished.comments === 1 ? "Copy comment" : "Copy comments"}
                variant="outline"
                size="sm"
                className="mr-auto"
              />
            )}
            <Button size="sm" variant="ghost" onClick={() => setUnfinished(null)}>
              Keep reviewing
            </Button>
            <Button size="sm" onClick={finish} disabled={submitting}>
              Finish anyway
            </Button>
          </div>
        </div>
      )}
      {roundtrip && requesting && (
        <div className="flex w-72 flex-col gap-1">
          <textarea
            ref={noteRef}
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
            placeholder="What should change?"
            rows={3}
            className="w-full rounded-md border border-border bg-background px-2 py-1 text-sm"
          />
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-muted-foreground">
              {comments.length === 1 && "Your comment goes too."}
              {comments.length > 1 && `Your ${comments.length} comments go too.`}
              {answers.length > 0 &&
                `${comments.length > 0 ? " " : ""}Your answers to ${answers.length} finding${answers.length === 1 ? "" : "s"} go too.`}
            </span>
            <Button size="sm" variant="destructive" onClick={requestChanges} disabled={submitting}>
              Submit request
            </Button>
          </div>
        </div>
      )}
      {submitError && <p className="text-xs text-[var(--color-risk-high)]">{submitError}</p>}
    </div>
  );
}
