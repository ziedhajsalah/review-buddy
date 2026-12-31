/** Public API of `src/main/agent`: other modules import only from here. */
export type { AgentCheckResult, AgentProvider } from "./provider.ts";
export { ClaudeProvider } from "./providers/claude.ts";
export { ProviderRegistry } from "./registry.ts";
export { ReviewJobs } from "./review-job.ts";
