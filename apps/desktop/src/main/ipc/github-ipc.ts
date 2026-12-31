import { IPC } from "../../shared/ipc/index.ts";
import type { GitHubAuth, GitHubPulls, GitHubRepos } from "../github/index.ts";
import { handle } from "./handle.ts";

/**
 * Answers the settings view and the repository and PR lists. No answer
 * carries the token: a GitHubStatus, repositories, or PRs.
 */
export function registerGitHubIpc(
  auth: GitHubAuth,
  repos: GitHubRepos,
  pulls: GitHubPulls,
  isTrusted: (url: string) => boolean,
): void {
  handle(IPC.githubStatus, isTrusted, () => auth.status());
  handle(IPC.githubSignInWithToken, isTrusted, (token) => auth.signInWithToken(token));
  handle(IPC.githubUseGh, isTrusted, () => auth.useGh());
  handle(IPC.githubSignOut, isTrusted, () => auth.signOut());
  handle(IPC.githubRepos, isTrusted, (page) => repos.list(page));
  handle(IPC.githubMarkRepoUsed, isTrusted, (fullName) => repos.markUsed(fullName));
  handle(IPC.githubPulls, isTrusted, (fullName, page) => pulls.list(fullName, page));
}
