/**
 * Display settings — the reviewer's local view preferences (source D). Persisted
 * to a host-scoped cookie and mapped onto @pierre/diffs' FileDiffOptions.
 */

import { useWorkerPool } from "@pierre/diffs/react";
import type { DisplaySettings } from "@review-buddy/core/types";
import { useCallback, useEffect } from "react";
import { DEFAULT_SETTINGS, granularityToLineDiffType } from "../lib/displaySettings.ts";
import { usePersistedState } from "./usePersistedState.ts";

const KEY = "rb.display";

export function useDisplaySettings() {
  const [settings, setSettings] = usePersistedState(KEY, DEFAULT_SETTINGS, "cookie");
  const pool = useWorkerPool();

  useEffect(() => {
    void pool
      ?.setRenderOptions({
        lineDiffType: granularityToLineDiffType(settings.granularity),
      })
      ?.catch(() => {});
  }, [pool, settings.granularity]);

  const update = useCallback(
    (patch: Partial<DisplaySettings>) => setSettings((s) => ({ ...s, ...patch })),
    [setSettings],
  );

  return [settings, update] as const;
}
