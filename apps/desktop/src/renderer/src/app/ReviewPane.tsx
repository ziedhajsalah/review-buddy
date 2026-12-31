import { type ReviewApi, ReviewViewer } from "@review-buddy/viewer";
import { Button } from "@review-buddy/viewer/ui";
import { FIXTURE_REVIEW_KEY, type GitHubStatus } from "../../../shared/ipc/index.ts";
import { DoneBar, type PostReviewBridge } from "../features/post-review/index.ts";
import type { View } from "./view.ts";

/** A review in the viewer, with a bar above it when it is outdated or done. */
export function ReviewPane({
  bridge,
  api,
  view,
  reviewKey,
  pr,
  doneAt,
  github,
  blocked,
  onReviewAgain,
  onPosted,
  onSignedOut,
}: {
  bridge: PostReviewBridge;
  api: ReviewApi;
  view: View;
  reviewKey: string;
  /** `owner/repo#123`. */
  pr: string;
  doneAt: string | undefined;
  github: GitHubStatus | null;
  /** Why no review can run. */
  blocked: string | undefined;
  onReviewAgain: (pr: string) => void;
  onPosted: () => void;
  onSignedOut: () => void;
}) {
  return (
    <div className="flex h-full flex-col">
      {view.kind === "review" && view.outdated ? (
        <div
          role="status"
          className="flex shrink-0 items-center gap-3 border-b border-rb-focus-border bg-rb-focus-bg px-5 py-2.5 text-sm text-rb-focus-fg"
        >
          <span className="min-w-0 flex-1">
            This review is for an older commit: {view.pr} has new commits since.
          </span>
          <Button
            size="sm"
            disabled={!!blocked}
            title={blocked}
            onClick={() => onReviewAgain(view.pr)}
          >
            Review again
          </Button>
        </div>
      ) : doneAt && reviewKey !== FIXTURE_REVIEW_KEY ? (
        // Done (US-17), and from there posting to GitHub (US-20).
        <DoneBar
          bridge={bridge}
          reviewKey={reviewKey}
          pr={pr}
          doneAt={doneAt}
          github={github}
          onPosted={onPosted}
          onSignedOut={onSignedOut}
        />
      ) : null}
      <div className="min-h-0 flex-1">
        {/* A new job remounts the viewer, even for the same PR head. */}
        <ReviewViewer key={`${reviewKey}:${view.kind === "job" ? view.id : 0}`} api={api} />
      </div>
    </div>
  );
}
