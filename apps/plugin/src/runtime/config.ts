/**
 * The REVIEW_BUDDY_* environment, in one place. Read on every call, not at
 * import: tests and long-lived MCP servers see the environment of the moment.
 */
export const config = {
  /** Base ref for a branch review. */
  base: (): string | undefined => process.env.REVIEW_BUDDY_BASE,
  /** The model named as the review's author. */
  model: (): string => process.env.REVIEW_BUDDY_MODEL ?? "claude",
  /** Show the verdict UI, and hand the verdict back to the agent. */
  roundtrip: (): boolean => !!process.env.REVIEW_BUDDY_ROUNDTRIP,
  /** Do not open a browser. */
  noOpen: (): boolean => !!process.env.REVIEW_BUDDY_NO_OPEN,
  /** The repository to review when the agent names none (standalone). */
  cwd: (): string | undefined => process.env.REVIEW_BUDDY_CWD,
};
