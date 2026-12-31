/**
 * The REVIEW_BUDDY_* environment, in one place. Read on every call, not at
 * import: tests and long-lived MCP servers see the environment of the moment.
 */
import { homedir } from "node:os";
import { join } from "node:path";

export const config = {
  /** Base ref for a branch review. */
  base: (): string | undefined => process.env.REVIEW_BUDDY_BASE,
  /** The model named as the review's author. */
  model: (): string => process.env.REVIEW_BUDDY_MODEL ?? "claude",
  /**
   * Whether the reviewer's verdict and comments go back to the agent: on
   * unless REVIEW_BUDDY_ROUNDTRIP is "0", "false", "off" or "no".
   */
  roundtrip: (env: NodeJS.ProcessEnv = process.env): boolean => {
    const value = env.REVIEW_BUDDY_ROUNDTRIP?.trim().toLowerCase();
    return !(value && ["0", "false", "off", "no"].includes(value));
  },
  /** `~/.review-buddy/rounds`, or REVIEW_BUDDY_STATE_DIR/rounds when set. */
  roundsDir: (env: NodeJS.ProcessEnv = process.env): string => {
    const base = env.REVIEW_BUDDY_STATE_DIR?.trim();
    return base ? join(base, "rounds") : join(homedir(), ".review-buddy", "rounds");
  },
  /** Do not open a browser. */
  noOpen: (): boolean => !!process.env.REVIEW_BUDDY_NO_OPEN,
  /** The repository to review when the agent names none (standalone). */
  cwd: (): string | undefined => process.env.REVIEW_BUDDY_CWD,
};
