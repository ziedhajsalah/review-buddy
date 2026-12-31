import { tmpdir } from "node:os";
import { app } from "electron";
import type { ModelChoice } from "../../shared/ipc/index.ts";
import {
  type ClaudeCode,
  createModelDefault,
  fetchSupportedModels,
  ModelCatalog,
  type ModelDefault,
} from "../agent/index.ts";
import type { SettingsFile } from "../settings/index.ts";

/** The models reviews can run on, and the default choice (US-22). */
export interface ReviewModels {
  catalog: ModelCatalog;
  default: ModelDefault;
}

/**
 * The models the installed Claude Code offers this account (US-22). Asking it
 * starts a `claude` process and sends no turn, so it costs no tokens; the
 * answer is remembered until Settings asks again or the binary changes. The
 * default choice is kept in the app settings.
 */
export function createReviewModels(settings: SettingsFile, claudeCode: ClaudeCode): ReviewModels {
  const catalog = new ModelCatalog({
    fetch: async () => {
      const claude = await claudeCode.ready(); // no usable Claude Code → the fallback list
      // Loaded here, not at start: the SDK is large.
      const { query } = await import("@anthropic-ai/claude-agent-sdk");
      return fetchSupportedModels(query, {
        pathToClaudeCodeExecutable: claude.path,
        clientApp: `review-buddy-desktop/${app.getVersion()}`,
        cwd: tmpdir(),
      });
    },
    log: (line) => console.warn(`[review-buddy] ${line}`),
  });
  const storage = {
    read: () => settings.read(),
    update: ({ model, effort }: ModelChoice) => settings.update({ model, effort }),
  };
  return { catalog, default: createModelDefault(storage, catalog) };
}
