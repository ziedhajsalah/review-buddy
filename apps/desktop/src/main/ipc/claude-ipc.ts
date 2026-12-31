import { IPC } from "../../shared/ipc/index.ts";
import type { ClaudeCode } from "../agent/index.ts";
import { handle } from "./handle.ts";

/**
 * The installed Claude Code (US-21). The renderer never sends a path: the
 * file dialog runs in main (`choosePath`), so a page cannot make main run a
 * program of its choice.
 */
export function registerClaudeIpc(
  claude: ClaudeCode,
  choosePath: () => Promise<string | undefined>,
  isTrusted: (url: string) => boolean,
): void {
  handle(IPC.claudeStatus, isTrusted, () => claude.status());
  handle(IPC.claudeCheck, isTrusted, () => claude.check());
  handle(IPC.claudeChoose, isTrusted, async () => {
    const path = await choosePath();
    return path ? claude.choose(path) : claude.status();
  });
  handle(IPC.claudeSearch, isTrusted, () => claude.choose(undefined));
}
