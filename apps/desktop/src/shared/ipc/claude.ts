/** The installed Claude Code (US-21). */
import type { ModelsBridge } from "./models.ts";

/**
 * The installed Claude Code the reviews run (US-21). "missing": not found
 * (or the chosen one is gone); "too-old": older than the Agent SDK's Claude
 * Code version; "broken": it did not answer `--version` like Claude Code.
 */
export interface ClaudeCodeStatus {
  state: "ok" | "missing" | "too-old" | "broken";
  /** The binary checked (not for "missing"). */
  path?: string;
  /** "2.1.311" (for "ok" and "too-old"). */
  version?: string;
  /** The oldest version that works: the app's Agent SDK's Claude Code version. */
  minVersion: string;
  /** The user chose the binary (else the app searched for it). */
  chosen: boolean;
  /** "missing": where the app looked. */
  searched?: string[];
  /** What is wrong and what to do (not for "ok"). */
  message?: string;
  /** ISO time. */
  checkedAt: string;
}

/** Claude Code's install page (Settings links to it when none is found). */
export const CLAUDE_CODE_INSTALL_URL = "https://code.claude.com/docs/en/setup";

/** Every call here answers with the new status. */
export interface ClaudeBridge extends ModelsBridge {
  /** The last check (main checks at start and before each review). */
  status(): Promise<ClaudeCodeStatus>;
  /** Checks again. */
  check(): Promise<ClaudeCodeStatus>;
  /** Main opens a file dialog; the chosen binary is used from now on. */
  choose(): Promise<ClaudeCodeStatus>;
  /** Forgets the chosen binary and searches again. */
  search(): Promise<ClaudeCodeStatus>;
}
