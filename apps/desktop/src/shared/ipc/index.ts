/**
 * The IPC contract between main and the renderer. The preload script exposes
 * `window.reviewBuddy = { review, github, claude }`: the renderer wraps
 * `review` in a `ReviewApi` for the viewer (renderer/src/app/ipc-review-api.ts),
 * uses `github` in the settings view and the repository and PR lists, and
 * `claude` for the installed Claude Code (US-21). Types only, plus the
 * channel names: both sides import this module, so they cannot drift.
 */

export type { DesktopBridge } from "./bridge.ts";
export { IPC } from "./channels.ts";
export { CLAUDE_CODE_INSTALL_URL, type ClaudeBridge, type ClaudeCodeStatus } from "./claude.ts";
export type {
  GitHubBridge,
  GitHubListError,
  GitHubStatus,
  PullLabel,
  PullPage,
  PullSummary,
  RepoPage,
  RepoSummary,
} from "./github.ts";
export type { ReviewErrorKind, ReviewJobStatus, ReviewJobsBridge, ReviewPhase } from "./jobs.ts";
export type {
  ClaudeModelCatalog,
  ClaudeModelOption,
  ModelChoice,
  ModelsBridge,
  ReviewEffort,
} from "./models.ts";
export type {
  PostedReview,
  PostingBridge,
  PostReviewRequest,
  PostReviewResult,
  PostVerdict,
} from "./posting.ts";
export { FIXTURE_REVIEW_KEY, type ReviewBridge, type ReviewViewerBridge } from "./review.ts";
export type { CloneInfo, ClonesBridge, SavedReviewInfo, SavedReviewsBridge } from "./storage.ts";
