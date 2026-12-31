/** The GitHub login, repositories and pull requests. */
import type { ReviewEffort } from "./models.ts";
import type { PostVerdict } from "./posting.ts";

/**
 * The GitHub login as the renderer sees it. Never the token: it stays in main.
 */
export interface GitHubStatus {
  signedIn: boolean;
  login?: string;
  name?: string | null;
  /** "gh": the GitHub CLI's login; "token": a token the user pasted. */
  source?: "gh" | "token";
  /** Where a pasted token is kept: encrypted on disk, or only for this run. */
  tokenStorage: "encrypted" | "memory";
  /** A `gh` binary was found (it may still be logged out). */
  ghInstalled: boolean;
  /** Why the last step failed, in words for the user. */
  error?: string;
}

/** A repository the GitHub login can see (US-13). */
export interface RepoSummary {
  /** `owner/name`, as GitHub spells it. */
  fullName: string;
  owner: string;
  name: string;
  private: boolean;
  archived: boolean;
  fork: boolean;
  description: string | null;
  /** Last push (ISO time); null for an empty repository. */
  pushedAt: string | null;
}

/** One page of the repositories, most recently pushed first. */
export interface RepoPage {
  ok: true;
  page: number;
  repos: RepoSummary[];
  hasMore: boolean;
  /** Page 1 only: the repositories used last in the app, most recent first. */
  recent?: RepoSummary[];
}

/** A label on a pull request, as GitHub sends it. */
export interface PullLabel {
  name: string;
  /** 6 hex digits, no `#`; empty if GitHub sent none we can use. */
  color: string;
  description?: string;
}

/** An open pull request in the PR list (US-14). */
export interface PullSummary {
  number: number;
  title: string;
  author: string;
  /**
   * The logins GitHub has a *pending* review request for. A reviewer who has
   * already submitted a review is no longer listed. Team requests are not
   * resolved to their members, so they are not here.
   */
  requestedReviewers: string[];
  /** The PR's labels, in GitHub's order. */
  labels: PullLabel[];
  /** ISO time of the last update. */
  updatedAt: string;
  draft: boolean;
  url: string;
  headSha: string;
  /** From the PR itself (the list has no sizes); missing if that read failed. */
  size?: { additions: number; deletions: number; changedFiles: number };
  /** The newest review made in the app for this PR, at whatever head it had. */
  review?: {
    reviewKey: string;
    headSha: string;
    doneAt?: string;
    posted?: PostVerdict;
    /** What it was reviewed with (US-22), for "run again on another model". */
    providerName?: string;
    model?: string;
    effort?: ReviewEffort;
  };
}

/** One page of a repository's open PRs, most recently updated first. */
export interface PullPage {
  ok: true;
  /** `owner/name`. */
  repo: string;
  page: number;
  pulls: PullSummary[];
  hasMore: boolean;
}

/** A GitHub list (repositories, PRs) that could not be read. */
export interface GitHubListError {
  ok: false;
  /**
   * "signed-out": no GitHub login. "token-rejected": GitHub refused the token
   * (expired or revoked); main has signed out. "failed": anything else.
   */
  reason: "signed-out" | "token-rejected" | "failed";
  error: string;
}

/** Every call answers with the new status; failures set `error`. */
export interface GitHubBridge {
  status(): Promise<GitHubStatus>;
  /** The token goes to main only; nothing ever sends it back. */
  signInWithToken(token: string): Promise<GitHubStatus>;
  useGh(): Promise<GitHubStatus>;
  signOut(): Promise<GitHubStatus>;
  /** Page 1, 2, … of the repositories (100 per page). Failures are answers, not rejections. */
  repos(page: number): Promise<RepoPage | GitHubListError>;
  /** Marks a repository as just used, so it is listed first next time. */
  markRepoUsed(fullName: string): Promise<void>;
  /** Page 1, 2, … of a repository's open PRs (30 per page), with sizes. */
  pulls(fullName: string, page: number): Promise<PullPage | GitHubListError>;
}
