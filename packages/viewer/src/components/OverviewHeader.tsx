import type { ResolvedReview } from "@review-buddy/core/types";
import type { ReactNode } from "react";
import { DiffStat } from "./DiffStat.tsx";
import { RoundBadge } from "./Round.tsx";
import { Badge } from "./ui/badge.tsx";

/** The pull request: title, author, branches, size. `children`: the actions beside the title. */
export function OverviewHeader({
  review,
  children,
}: {
  review: ResolvedReview;
  children: ReactNode;
}) {
  const { pr, meta, stats } = review;
  return (
    <header className="mb-7">
      <div className="flex items-start justify-between gap-3">
        <h1 className="font-serif text-[2.6rem] font-normal leading-[1.08] tracking-[-0.015em]">
          {pr.title || "Untitled review"}
        </h1>
        <div className="flex shrink-0 items-center gap-0.5">{children}</div>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.82rem] text-muted-foreground">
        <span>{pr.author || "unknown"}</span>
        <span aria-hidden>·</span>
        <span className="font-mono text-xs">
          {pr.base} ← {pr.head}
        </span>
        <span aria-hidden>·</span>
        <DiffStat additions={stats.additions} deletions={stats.deletions} />
        <span aria-hidden>·</span>
        <span>
          {stats.filesChanged} file{stats.filesChanged === 1 ? "" : "s"}
        </span>
        {review.round && <RoundBadge round={review.round.number} />}
        {meta.aiGenerated && (
          <Badge
            variant="outline"
            className="rounded-full px-2 py-0.5 text-[0.68rem] font-semibold"
            title={`Prompt v${meta.promptVersion} · ${new Date(meta.generatedAt).toLocaleString()}`}
          >
            ✦ AI-generated · {meta.generatedBy}
          </Badge>
        )}
      </div>
    </header>
  );
}
