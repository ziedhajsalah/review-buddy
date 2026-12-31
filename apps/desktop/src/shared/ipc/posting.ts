/** Posting a review to GitHub (US-20). */
/**
 * A review posted to GitHub (US-20): "approve" and "request_changes" are a
 * verdict, "comment" only adds the text. GitHub does not let a PR's author
 * approve it or request changes on it.
 */
export type PostVerdict = "approve" | "request_changes" | "comment";

/** What the reviewer posts: exactly this text, with this verdict. */
export interface PostReviewRequest {
  verdict: PostVerdict;
  /** Markdown; may be empty only to approve. */
  body: string;
}

/** A review the app posted to GitHub (the last one, kept with the saved review). */
export interface PostedReview {
  verdict: PostVerdict;
  /** ISO time. */
  postedAt: string;
  /** The review on GitHub. */
  url: string;
  /** The GitHub login that posted it. */
  login: string;
}

/**
 * The answer to a post. Failures are answers, not rejections: "outdated" (the
 * PR has new commits since the review), "signed-out", "token-rejected"
 * (main has signed out), "failed" (anything else; `error` says what).
 */
export type PostReviewResult =
  | { ok: true; posted: PostedReview }
  | { ok: false; reason: "outdated" | "signed-out" | "token-rejected" | "failed"; error: string };

/** Posting to GitHub, after the user confirmed it. */
export interface PostingBridge {
  /**
   * Posts a review of this PR head to GitHub (US-20), as the app's GitHub
   * login, after the user confirmed it. Main refuses it if the PR has new
   * commits since: the review is about the commit it was made for.
   */
  post(reviewKey: string, request: PostReviewRequest): Promise<PostReviewResult>;
  /** The last review posted for this one, if any. */
  posted(reviewKey: string): Promise<PostedReview | null>;
}
