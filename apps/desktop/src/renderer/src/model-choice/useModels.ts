import { useCallback, useEffect, useRef, useState } from "react";
import type {
  ModelChoice,
  ModelList,
  ModelsBridge,
  ProviderStatus,
} from "../../../shared/ipc/index.ts";

/** Ask for models only once a picker is visible. Discard replies from a previous CLI. */
export function useModels(bridge: ModelsBridge, provider?: ProviderStatus) {
  const id = provider?.supportsModels ? provider.id : undefined;
  const path = provider?.path;
  const [catalog, setCatalog] = useState<ModelList | null>(null);
  const [choice, setChoice] = useState<ModelChoice>({});
  const [busy, setBusy] = useState(false);
  const [requested, setRequested] = useState(false);
  const ensure = useCallback(() => setRequested(true), []);
  const revision = useRef(0);
  const catalogRevision = useRef(0);

  useEffect(() => {
    const current = ++revision.current;
    setChoice({});
    if (id)
      void bridge.choice(id).then(
        (value) => {
          if (current === revision.current) setChoice(value);
        },
        () => {},
      );
  }, [bridge, id]);

  const load = useCallback(
    (refresh = false) => {
      const current = ++catalogRevision.current;
      if (!id) return;
      setBusy(true);
      void bridge
        .models(id, refresh)
        .then(
          (value) => {
            if (current === catalogRevision.current) setCatalog(value);
          },
          () => {},
        )
        .finally(() => {
          if (current === catalogRevision.current) setBusy(false);
        });
    },
    [bridge, id],
  );

  // biome-ignore lint/correctness/useExhaustiveDependencies: a new executable can offer different models
  useEffect(() => {
    setCatalog(null);
    if (requested) return load();
  }, [load, requested, path]);

  const save = (next: ModelChoice) => {
    if (!id) return;
    const current = ++revision.current;
    setChoice(next);
    void bridge.setChoice(id, next).then(
      (value) => {
        if (current === revision.current) setChoice(value);
      },
      () => {},
    );
  };

  return {
    supported: !!id,
    providerName: provider?.name,
    models: catalog?.models ?? [],
    defaultModel: catalog?.defaultModel,
    fallback: catalog?.fallback ?? false,
    fallbackError: catalog?.error,
    loading: catalog === null,
    busy,
    ensure,
    reload: () => load(true),
    choice,
    setChoice: save,
  };
}
export type Models = ReturnType<typeof useModels>;
