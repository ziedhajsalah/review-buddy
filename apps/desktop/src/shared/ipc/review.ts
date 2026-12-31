/** The review calls: what the viewer needs, and all of `window.reviewBuddy.review`. */
import type { ResolvedReview } from "@review-buddy/core/types";
import type {
  DoneResult,
  FileContent,
  FileSide,
  ViewerConfig,
} from "@review-buddy/core/viewer-api";
import type { ReviewJobsBridge } from "./jobs.ts";
import type { PostingBridge } from "./posting.ts";
import type { ClonesBridge, SavedReviewsBridge } from "./storage.ts";

/** The sample review main loads at startup (the "Sample review" tab). */
export const FIXTURE_REVIEW_KEY = "fixture";

/** What the viewer needs to show a review. Every call names the review it is about. */
export interface ReviewViewerBridge {
  getReview(reviewKey: string): Promise<ResolvedReview>;
  getFileContent(reviewKey: string, path: string, side: FileSide): Promise<FileContent>;
  getConfig(): Promise<ViewerConfig>;
  done(reviewKey: string, result: DoneResult): Promise<void>;
}

/**
 * Everything about reviews that the preload script exposes. A screen asks for
 * the part it uses, not for all of it.
 */
export interface ReviewBridge
  extends ReviewViewerBridge,
    ReviewJobsBridge,
    SavedReviewsBridge,
    ClonesBridge,
    PostingBridge {}
