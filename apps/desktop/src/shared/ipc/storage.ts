import type { ProviderSnapshot } from "./agent.ts";
/** What the app keeps on disk: saved reviews (US-16) and local copies (US-19). */
import type { ReviewEffort } from "./models.ts";
import type { PostedReview } from "./posting.ts";

/** A review saved on disk (US-16), as the settings list it. */
export interface SavedReviewInfo {
  provider?: ProviderSnapshot;
  reviewKey: string;
  /** `owner/repo#123`. */
  pr: string;
  title: string;
  /** The PR head the review is for. */
  headSha: string;
  /** ISO time. */
  savedAt: string;
  /** Size of the saved file. */
  bytes: number;
  /** When the reviewer pressed Done (US-17). */
  doneAt?: string;
  /** The model that wrote it (as the provider reported it) and the effort asked for. */
  model?: string;
  effort?: ReviewEffort;
  /** The last review posted to GitHub for this commit (US-20). */
  posted?: PostedReview;
}

/**
 * A local copy of a repository (US-19), made to review a PR too large for
 * GitHub's diff API, as the settings list it.
 */
export interface CloneInfo {
  /** `owner/repo`, lower case. */
  repo: string;
  /** Disk use. */
  bytes: number;
  /** ISO time it was last used. */
  usedAt: string;
  /** A review is reading it now: it cannot be deleted. */
  inUse: boolean;
}

/** The reviews saved on disk. */
export interface SavedReviewsBridge {
  /** The saved reviews, newest first. */
  saved(): Promise<SavedReviewInfo[]>;
  /** Deletes one saved review (and forgets it); answers with the ones left. */
  deleteSaved(reviewKey: string): Promise<SavedReviewInfo[]>;
  deleteAllSaved(): Promise<SavedReviewInfo[]>;
}

/** The local copies of repositories. */
export interface ClonesBridge {
  /** The local copies of repositories (US-19), most recently used first. */
  clones(): Promise<CloneInfo[]>;
  /** Deletes one copy (`owner/repo`); refused while a review uses it. Answers with the ones left. */
  deleteClone(repo: string): Promise<CloneInfo[]>;
  /** Deletes every copy no review is using. */
  deleteAllClones(): Promise<CloneInfo[]>;
}
