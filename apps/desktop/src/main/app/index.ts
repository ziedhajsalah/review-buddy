/** Public API of `src/main/app`: what the entry point starts. */

export { chooseAgentPath } from "./agent-dialog.ts";
export { agentCheck, prCheck } from "./checks.ts";
export { identifyApp } from "./identity.ts";
export { hardenSessions, registerAppScheme, serveRenderer } from "./protocol.ts";
export { isTrustedPage } from "./renderer-page.ts";
export { createReviewJobs } from "./review-jobs.ts";
export {
  appSettings,
  createGitHubAuth,
  createGitHubPulls,
  createGitHubRepos,
  createPrClones,
  createProviders,
  createReviewPosting,
  createReviewStore,
} from "./services.ts";
export { createWindow, hardenNavigation } from "./window.ts";
