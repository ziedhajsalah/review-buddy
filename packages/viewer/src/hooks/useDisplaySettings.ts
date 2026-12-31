/**
 * Display settings — the reviewer's local view preferences (source D). Persisted
 * to a host-scoped cookie and mapped onto @pierre/diffs' FileDiffOptions.
 */

import { useWorkerPool } from "@pierre/diffs/react";
import type { DisplaySettings } from "@review-buddy/core/types";
import { useCallback, useEffect, useMemo } from "react";
import {
  DEFAULT_SETTINGS,
  diffThemes,
  granularityToLineDiffType,
  sanitizeSettings,
} from "../lib/displaySettings.ts";
import { readPersisted, usePersistedState } from "./usePersistedState.ts";

const KEY = "rb.display";

/** Saved settings, read outside React (the worker pool is created before first render). */
export function readDisplaySettings(): DisplaySettings {
  return sanitizeSettings(readPersisted(KEY, DEFAULT_SETTINGS, "cookie"));
}

export function useDisplaySettings() {
  const [stored, setSettings] = usePersistedState(KEY, DEFAULT_SETTINGS, "cookie");
  const settings = useMemo(() => sanitizeSettings(stored), [stored]);
  const pool = useWorkerPool();
  const { granularity, lightTheme, darkTheme } = settings;

  // While the pool is working, @pierre/diffs highlights with the POOL's render
  // options, not the card's — so a theme change must reach the pool.
  useEffect(() => {
    void pool
      ?.setRenderOptions({
        lineDiffType: granularityToLineDiffType(granularity),
        theme: diffThemes({ lightTheme, darkTheme }),
      })
      ?.catch(() => {});
  }, [pool, granularity, lightTheme, darkTheme]);

  const update = useCallback(
    (patch: Partial<DisplaySettings>) => setSettings((s) => ({ ...s, ...patch })),
    [setSettings],
  );

  return [settings, update] as const;
}
