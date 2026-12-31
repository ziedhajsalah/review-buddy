/** Public API of `src/main/app`: what the entry point starts. */
export { agentCheck, prCheck } from "./checks.ts";
export { chooseClaudePath } from "./claude-dialog.ts";
export { identifyApp } from "./identity.ts";
export { createReviewModels } from "./models.ts";
export { hardenSessions, registerAppScheme, serveRenderer } from "./protocol.ts";
export { isTrustedPage } from "./renderer-page.ts";
export { createReviewJobs } from "./review-jobs.ts";
export {
  appSettings,
  createClaudeCode,
  createGitHubAuth,
  createGitHubPulls,
  createGitHubRepos,
  createPrClones,
  createReviewPosting,
  createReviewStore,
} from "./services.ts";
export { createWindow, hardenNavigation } from "./window.ts";
