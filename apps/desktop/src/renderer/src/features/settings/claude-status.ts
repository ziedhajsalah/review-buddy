import type { ClaudeCodeStatus } from "../../../../shared/ipc/index.ts";

/**
 * Why reviews cannot run Claude Code, or undefined if they can (or the first
 * check is not back yet: main checks again before each review anyway).
 */
export function claudeBlocked(status: ClaudeCodeStatus | null): string | undefined {
  if (!status || status.state === "ok") return undefined;
  return status.message ?? "Claude Code cannot run. See Settings.";
}

/** The card's title for a status. */
export function claudeTitle(status: ClaudeCodeStatus): string {
  switch (status.state) {
    case "ok":
      return `Claude Code ${status.version}`;
    case "missing":
      return status.chosen ? "The chosen Claude Code is gone" : "Claude Code not found";
    case "too-old":
      return `Claude Code ${status.version} is too old`;
    case "broken":
      return "Claude Code does not answer";
  }
}
