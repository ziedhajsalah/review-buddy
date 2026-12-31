import type { ModelChoice } from "../../shared/ipc/index.ts";
import { clampChoice, parseModelChoice } from "../../shared/models/index.ts";
import type { ModelCatalog } from "./models.ts";

/** The default model and effort, as Settings reads and writes them (US-22). */
export interface ModelDefault {
  get(): Promise<ModelChoice>;
  /** `choice` comes from the renderer: the setter checks it. */
  set(choice: unknown): Promise<ModelChoice>;
}

/** Where the default is kept. */
export interface ModelChoiceStorage {
  read(): Promise<unknown>;
  update(choice: ModelChoice): Promise<unknown>;
}

/**
 * The model and effort reviews use unless a run overrides them (US-22). Both
 * are checked on the way in and on the way out: the settings file can be
 * edited by hand, and the renderer sends what the pickers show.
 */
export function createModelDefault(
  storage: ModelChoiceStorage,
  catalog: Pick<ModelCatalog, "known">,
): ModelDefault {
  return {
    get: async () => parseModelChoice(await storage.read()),
    set: async (value) => {
      const { model, effort } = clampChoice(catalog.known(), parseModelChoice(value));
      await storage.update({ model, effort });
      return { ...(model ? { model } : {}), ...(effort ? { effort } : {}) };
    },
  };
}
