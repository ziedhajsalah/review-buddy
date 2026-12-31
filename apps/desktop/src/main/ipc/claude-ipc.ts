import { IPC } from "../../shared/ipc/index.ts";
import type { ClaudeCode, ModelCatalog, ModelDefault } from "../agent/index.ts";
import { handle } from "./handle.ts";

/**
 * The installed Claude Code (US-21). The renderer never sends a path: the
 * file dialog runs in main (`choosePath`), so a page cannot make main run a
 * program of its choice. It also picks the model and effort reviews run on
 * (US-22): the model list comes from that Claude Code, not from the page.
 */
export function registerClaudeIpc(
  claude: ClaudeCode,
  choosePath: () => Promise<string | undefined>,
  catalog: ModelCatalog,
  modelDefault: ModelDefault,
  isTrusted: (url: string) => boolean,
): void {
  handle(IPC.claudeModels, isTrusted, (refresh) => catalog.list(refresh));
  handle(IPC.claudeChoice, isTrusted, () => modelDefault.get());
  handle(IPC.claudeSetChoice, isTrusted, (choice) => modelDefault.set(choice));
  handle(IPC.claudeStatus, isTrusted, () => claude.status());
  handle(IPC.claudeCheck, isTrusted, () => claude.check());
  handle(IPC.claudeChoose, isTrusted, async () => {
    const path = await choosePath();
    if (!path) return claude.status();
    // Another Claude Code may offer other models.
    catalog.forget();
    return claude.choose(path);
  });
  handle(IPC.claudeSearch, isTrusted, () => {
    catalog.forget();
    return claude.choose(undefined);
  });
}
