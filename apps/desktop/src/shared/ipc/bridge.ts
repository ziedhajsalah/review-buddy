import type { AgentBridge } from "./agent.ts";
import type { GitHubBridge } from "./github.ts";
import type { ReviewBridge } from "./review.ts";

/** `window.reviewBuddy`. */
export interface DesktopBridge {
  review: ReviewBridge;
  github: GitHubBridge;
  agent: AgentBridge;
}
