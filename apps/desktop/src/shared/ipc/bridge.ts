import type { ClaudeBridge } from "./claude.ts";
import type { GitHubBridge } from "./github.ts";
import type { ReviewBridge } from "./review.ts";

/** `window.reviewBuddy`. */
export interface DesktopBridge {
  review: ReviewBridge;
  github: GitHubBridge;
  claude: ClaudeBridge;
}
