import { useCallback, useEffect, useRef, useState } from "react";
import type { ClaudeModelCatalog, ModelChoice, ModelsBridge } from "../../../shared/ipc/index.ts";

/**
 * The model list and the default choice, from main. The default is read at
 * once (it is just a settings read); the list is asked for by the first
 * screen that shows a picker (`ensure`), because asking it starts a `claude`
 * process. `setChoice` saves the default; `reload` asks Claude Code again.
 */
export function useModels(bridge: ModelsBridge) {
  const [catalog, setCatalog] = useState<ClaudeModelCatalog | null>(null);
  const [choice, setChoice] = useState<ModelChoice | null>(null);
  const [busy, setBusy] = useState(false);
  const asked = useRef(false);

  const load = useCallback(
    (refresh?: boolean) => {
      asked.current = true;
      setBusy(true);
      void bridge
        .models(refresh)
        .then(setCatalog, () => {})
        .finally(() => setBusy(false));
    },
    [bridge],
  );

  useEffect(() => {
    bridge.choice().then(setChoice, () => {});
  }, [bridge]);

  /** Saves the default; main answers with what it kept. */
  const save = useCallback(
    (next: ModelChoice) => {
      setChoice(next); // the pickers follow at once; main may clamp it
      void bridge.setChoice(next).then(setChoice, () => {});
    },
    [bridge],
  );

  return {
    models: catalog?.models ?? [],
    /** Which model Claude Code's default is, when it said so. */
    defaultModel: catalog?.defaultModel,
    fallback: catalog?.fallback ?? false,
    fallbackError: catalog?.error,
    loading: catalog === null,
    busy,
    /** Asks for the list the first time a picker is shown. */
    ensure: useCallback(() => {
      if (!asked.current) load();
    }, [load]),
    reload: () => load(true),
    choice: choice ?? {},
    setChoice: save,
  };
}

/** The model list and the default choice, as the app shell passes them on. */
export type Models = ReturnType<typeof useModels>;
