import { Badge, Button } from "@review-buddy/viewer/ui";
import type { ModelOption, PullSummary } from "../../../../shared/ipc/index.ts";
import { choiceLabel } from "../../../../shared/models/index.ts";
import { elapsed, timeAgo } from "../../lib/format.ts";
import { postedLabel } from "../../lib/posted-label.ts";
import { PHASES } from "../../lib/review-phases.ts";
import { useNow } from "../../lib/use-now.ts";
import { PullLabels } from "./PullLabels.tsx";
import { type PullOwnership, type PullRowState, sizeText } from "./pull-state.ts";

/** One PR: its size and state, and what can be done with it now. */
export function PullRow({
  pull,
  row,
  ownership,
  selected,
  onToggle,
  onReview,
  onOpenReview,
  onFollow,
  onStop,
  blocked,
  models,
}: {
  pull: PullSummary;
  row: PullRowState;
  ownership: PullOwnership;
  blocked?: string;
  selected: boolean;
  onToggle: () => void;
  onReview: (fresh: boolean) => void;
  /** The model list, to name what the review was made with (US-22). */
  models: ModelOption[];
  onOpenReview: (review: {
    reviewKey: string;
    pr: string;
    outdated: boolean;
    doneAt?: string;
  }) => void;
  onFollow: (jobId: number) => void;
  onStop: (jobId: number) => void;
}) {
  const n = pull.number;
  const { job, review, failed } = row;
  const { mine, reviewRequested } = ownership;
  // What the review shown here was made with (US-22).
  const madeWith = [review?.providerName, choiceLabel(models, review)].filter(Boolean).join(" · ");
  const now = useNow(job?.state === "running");
  return (
    <li
      className={`flex flex-wrap items-center gap-3 border-l-2 px-4 py-3 ${
        reviewRequested ? "border-l-primary" : mine ? "border-l-border" : "border-l-transparent"
      }`}
    >
      <input
        type="checkbox"
        aria-label={`Select #${n}`}
        checked={selected && !job}
        disabled={!!job}
        onChange={onToggle}
        className="size-4 shrink-0 accent-primary"
      />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2 text-sm">
          <span className="w-9 shrink-0 font-mono text-xs text-muted-foreground">#{n}</span>
          <a
            href={pull.url}
            target="_blank"
            rel="noreferrer"
            className="min-w-0 truncate font-medium hover:text-primary hover:underline"
          >
            {pull.title}
          </a>
          {pull.draft ? (
            <Badge variant="outline" className="shrink-0 font-normal text-muted-foreground">
              Draft
            </Badge>
          ) : null}
          {reviewRequested ? (
            <Badge
              className="shrink-0 font-normal"
              title="GitHub is waiting for your review of this pull request."
            >
              Review requested
            </Badge>
          ) : null}
          <PullLabels labels={pull.labels} />
        </div>
        <div className="mt-0.5 truncate text-[0.72rem] text-muted-foreground">
          {mine ? (
            <span className="font-medium text-primary" title="You opened this pull request.">
              @{pull.author}
              <span className="sr-only"> (you)</span>
            </span>
          ) : (
            `@${pull.author}`
          )}
          {pull.updatedAt ? ` · updated ${timeAgo(pull.updatedAt, Date.now())}` : ""}
          {pull.size ? ` · ${sizeText(pull.size)}` : ""}
          {failed ? (
            <span className="text-destructive" title={failed}>
              {" "}
              · Last review failed: {failed.split("\n")[0]}
            </span>
          ) : null}
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        {job?.state === "running" ? (
          <>
            {/* The phase the job is in, as a bar: four phases, so each one
                that lands fills a quarter. No new data, just the phase index. */}
            <span
              aria-hidden
              className="hidden h-1 w-24 overflow-hidden rounded-full bg-secondary sm:block"
            >
              <span
                className="block h-full rounded-full bg-primary transition-[width]"
                style={{
                  width: `${((PHASES.findIndex((p) => p.phase === job.phase) + 1) / PHASES.length) * 100}%`,
                }}
              />
            </span>
            <Badge className="font-normal">Reviewing…</Badge>
            <span className="font-mono text-[0.7rem] tabular-nums text-muted-foreground">
              {PHASES.find((p) => p.phase === job.phase)?.short ?? "starting"}
              {job.startedAt !== undefined ? ` · ${elapsed(now - job.startedAt)}` : ""}
            </span>
            <Button
              variant="outline"
              size="sm"
              aria-label={`Show the progress of #${n}`}
              onClick={() => onFollow(job.id)}
            >
              Show progress
            </Button>
          </>
        ) : job ? (
          <>
            <Badge variant="outline" className="font-normal text-muted-foreground">
              Queued
            </Badge>
            <Button
              variant="ghost"
              size="sm"
              aria-label={`Take #${n} out of the queue`}
              onClick={() => onStop(job.id)}
            >
              Remove
            </Button>
          </>
        ) : (
          <>
            {madeWith ? (
              <span
                className="text-[0.7rem] text-muted-foreground"
                title="What this review was made with. Pick another above and run it again."
              >
                {madeWith}
              </span>
            ) : null}
            {review ? (
              <>
                {review.current && review.posted ? (
                  <Badge
                    variant="outline"
                    className="border-risk-low/40 bg-risk-low-bg font-normal text-risk-low"
                    title="You posted your review of this commit to GitHub."
                  >
                    {postedLabel(review.posted)} on GitHub
                  </Badge>
                ) : review.current && review.doneAt ? (
                  <Badge
                    variant="outline"
                    className="border-risk-low/40 bg-risk-low-bg font-normal text-risk-low"
                    title={`You pressed Done ${timeAgo(review.doneAt, Date.now())}.`}
                  >
                    Done ✓
                  </Badge>
                ) : review.current ? (
                  <Badge variant="outline" className="font-normal text-muted-foreground">
                    Reviewed
                  </Badge>
                ) : (
                  <Badge
                    variant="outline"
                    className="border-risk-medium/40 bg-risk-medium-bg font-normal text-risk-medium"
                    title="The PR has new commits since this review."
                  >
                    Outdated review
                  </Badge>
                )}
                <Button
                  variant="outline"
                  size="sm"
                  aria-label={`Open the review of #${n}`}
                  onClick={() =>
                    onOpenReview({
                      reviewKey: review.reviewKey,
                      pr: review.pr,
                      outdated: !review.current,
                      doneAt: review.doneAt,
                    })
                  }
                >
                  Open review
                </Button>
                {review.current ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={`Run the review of #${n} again`}
                    title={blocked ?? "Run the selected agent again on this commit"}
                    disabled={!!blocked}
                    onClick={() => onReview(true)}
                  >
                    Run again
                  </Button>
                ) : null}
              </>
            ) : null}
            {review?.current ? null : (
              <Button
                size="sm"
                aria-label={`Review #${n}`}
                disabled={!!blocked}
                title={blocked}
                onClick={() => onReview(false)}
              >
                {failed ? "Try again" : review ? "Review again" : "Review"}
              </Button>
            )}
          </>
        )}
      </div>
    </li>
  );
}
