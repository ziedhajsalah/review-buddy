import { Button } from "@review-buddy/viewer/ui";
import { useEffect, useState } from "react";
import type { GitHubStatus, PostedReview } from "../../../../shared/ipc/index.ts";
import { timeAgo } from "../../lib/format.ts";
import { postedLabel } from "../../lib/posted-label.ts";
import { PostDialog, type PostReviewBridge } from "./PostDialog.tsx";

/**
 * The bar above a review the reviewer marked done (US-17), with "Post to
 * GitHub…" (US-20) and what was posted last. Posting opens PostDialog.
 */
export function DoneBar({
  bridge,
  reviewKey,
  pr,
  doneAt,
  github,
  onPosted,
  onSignedOut,
}: {
  bridge: PostReviewBridge;
  reviewKey: string;
  /** `owner/repo#123`. */
  pr: string;
  doneAt: string;
  github: GitHubStatus | null;
  /** A review was posted (the PR list shows it). */
  onPosted?: () => void;
  /** A post found no usable login (main signed out): read the GitHub status again. */
  onSignedOut?: () => void;
}) {
  const [posted, setPosted] = useState<PostedReview | null>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    setPosted(null);
    bridge.posted(reviewKey).then(setPosted, () => {});
  }, [bridge, reviewKey]);
  const signedOut = github?.signedIn !== true;
  const now = Date.now();
  return (
    <>
      <div
        role="status"
        className="flex shrink-0 items-center gap-3 border-b border-risk-low/30 bg-risk-low-bg px-5 py-2.5 text-sm text-risk-low"
      >
        <span className="min-w-0 flex-1">
          You marked this review done {timeAgo(doneAt, now)}. Your viewed files are kept.
          {posted ? (
            <>
              {" "}
              {postedLabel(posted.verdict)} on GitHub {timeAgo(posted.postedAt, now)}
              {posted.login ? ` as @${posted.login}` : ""}:{" "}
              <a
                href={posted.url}
                target="_blank"
                rel="noreferrer"
                className="underline underline-offset-2"
              >
                view it
              </a>
              .
            </>
          ) : null}
        </span>
        <Button
          size="sm"
          variant={posted ? "outline" : "default"}
          disabled={signedOut}
          title={signedOut ? "Connect GitHub in Settings to post reviews." : undefined}
          onClick={() => setOpen(true)}
        >
          {posted ? "Post again…" : "Post to GitHub…"}
        </Button>
      </div>
      {open ? (
        <PostDialog
          bridge={bridge}
          reviewKey={reviewKey}
          pr={pr}
          login={github?.login}
          onClose={() => setOpen(false)}
          onSignedOut={onSignedOut}
          onPosted={(p) => {
            setPosted(p);
            setOpen(false);
            onPosted?.();
          }}
        />
      ) : null}
    </>
  );
}
