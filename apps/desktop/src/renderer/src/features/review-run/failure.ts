import type { ReviewErrorKind } from "../../../../shared/ipc/index.ts";

/** The title of a failed review, by what failed. */
export function failureTitle(
  kind: ReviewErrorKind | undefined,
  pr: string,
  providerName: string,
): string {
  switch (kind) {
    case "github":
      return `Could not read ${pr} from GitHub`;
    case "too-large":
      return `${pr} is too large for the GitHub API, and the local copy failed`;
    case "provider":
      return `${providerName} could not review ${pr}`;
    case "stopped":
      return `The review of ${pr} was stopped`;
    default:
      return `${providerName} did not finish the review of ${pr}`;
  }
}

/** What to do about it, when there is more to say than the error. */
export function failureHint(kind: ReviewErrorKind | undefined): string | undefined {
  switch (kind) {
    case "github":
      return "Check the GitHub login in Settings, and that it can read this repository.";
    case "too-large":
      return "The app reads PRs this large with git, from a local copy of the repository. Fix what the error says (git installed, the network, access to the repository), then try again.";
    case "agent":
      return "Trying again often works. The steps show how far it got.";
    default:
      return undefined;
  }
}
