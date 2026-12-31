import type { ResolvedReview } from "@review-buddy/core/types";
import type { PostVerdict } from "../../../../shared/ipc/index.ts";

/** GitHub's limit for a review text (main checks it too). */
const MAX_BODY = 65_536;

export const VERDICTS: { verdict: PostVerdict; label: string; hint: string }[] = [
  { verdict: "approve", label: "Approve", hint: "The PR can be merged." },
  { verdict: "request_changes", label: "Request changes", hint: "Something must change first." },
  { verdict: "comment", label: "Comment", hint: "Only your text, no verdict." },
];

/** The chapters as a Markdown list: title, risk, size. Never diff lines. */
export function chapterList(review: ResolvedReview): string {
  const lines = review.chapters.map((c, i) => {
    const files = `${c.fileCount} file${c.fileCount === 1 ? "" : "s"}`;
    return `${i + 1}. **${c.title.replace(/\s+/g, " ").trim()}** (${c.risk} risk, ${files}, +${c.additions} −${c.deletions})`;
  });
  return ["**Chapters** (from Review Buddy)", "", ...lines].join("\n");
}

/** Exactly the text that is posted: the summary, then the chapters if asked. */
export function postBody(summary: string, chapters: string | null): string {
  return [summary.trim(), chapters ?? ""].filter((part) => part !== "").join("\n\n");
}

/**
 * Why this post cannot be sent as it is, or undefined. Request changes and
 * Comment need the reviewer's own summary: the chapter list alone is not it.
 */
export function postProblem(
  verdict: PostVerdict,
  summary: string,
  body: string,
  author: string | undefined,
  login: string | undefined,
): string | undefined {
  if (verdict !== "comment" && author && login && author.toLowerCase() === login.toLowerCase()) {
    return "This is your own PR: GitHub lets you only comment on it.";
  }
  if (verdict !== "approve" && summary.trim() === "") {
    return verdict === "comment" ? "Write a comment first." : "Write what should change first.";
  }
  if (body.length > MAX_BODY) return `The text is too long for GitHub (${MAX_BODY} characters).`;
  return undefined;
}
