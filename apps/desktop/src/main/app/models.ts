import type { ModelChoice } from "../../shared/ipc/index.ts";
import type { SettingsFile } from "../settings/index.ts";

/** Keep Claude's existing model and effort defaults scoped to that provider. */
export function claudeModelStorage(settings: SettingsFile) {
  return {
    read: () => settings.read(),
    update: ({ model, effort }: ModelChoice) => settings.update({ model, effort }),
  };
}
