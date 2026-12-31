/**
 * The IPC contract between main and the renderer. The preload script exposes
 * `window.reviewBuddy = { review, github, agent }`: the renderer wraps
 * `review` in a `ReviewApi` for the viewer (renderer/src/app/ipc-review-api.ts),
 * uses `github` in the settings view and the repository and PR lists, and
 * `agent` for local review providers. Types only, plus the
 * channel names: both sides import this module, so they cannot drift.
 */

export {
  type AgentBridge,
  type AgentStatus,
  type BinaryStatus,
  PROVIDER_IDS,
  type ProviderId,
  type ProviderMetadata,
  type ProviderSnapshot,
  type ProviderStatus,
} from "./agent.ts";
export type { DesktopBridge } from "./bridge.ts";
export { IPC } from "./channels.ts";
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
  ModelChoice,
  ModelList,
  ModelOption,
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
