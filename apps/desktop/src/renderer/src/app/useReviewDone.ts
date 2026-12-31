import type { ReviewApi } from "@review-buddy/viewer";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  FIXTURE_REVIEW_KEY,
  type ReviewViewerBridge,
  type SavedReviewsBridge,
} from "../../../shared/ipc/index.ts";
import { ipcReviewApi } from "./ipc-review-api.ts";
import type { View } from "./view.ts";

/**
 * The shown review's `ReviewApi`, and when the reviewer pressed Done on it
 * (US-17): in this run, or before (kept with the saved review). `onDone` is
 * called after each Done.
 */
export function useReviewDone(
  bridge: ReviewViewerBridge & Pick<SavedReviewsBridge, "saved">,
  reviewKey: string,
  view: View,
  onDone: () => void,
): { api: ReviewApi; doneAt: string | undefined; forget: (deleted: string[]) => void } {
  // Reviews marked done in this run, by key, with the time.
  const [doneNow, setDoneNow] = useState<Record<string, string>>({});
  const api = useMemo(() => {
    const base = ipcReviewApi(bridge, reviewKey);
    return {
      ...base,
      done: async (result: Parameters<typeof base.done>[0]) => {
        await base.done(result);
        setDoneNow((d) => ({ ...d, [reviewKey]: new Date().toISOString() }));
        onDone();
      },
    };
  }, [bridge, reviewKey, onDone]);
  // A job's review may be a saved one that was done before (also before a
  // restart): Done is read from the saved reviews.
  const [savedDone, setSavedDone] = useState<{ reviewKey: string; doneAt?: string }>();
  useEffect(() => {
    if (view.kind !== "job" || reviewKey === FIXTURE_REVIEW_KEY) return;
    bridge.saved().then(
      (list) => {
        const found = list.find((i) => i.reviewKey.toLowerCase() === reviewKey.toLowerCase());
        setSavedDone({ reviewKey, doneAt: found?.doneAt });
      },
      () => {},
    );
  }, [bridge, reviewKey, view.kind]);
  const doneAt =
    doneNow[reviewKey] ??
    (view.kind === "review"
      ? view.doneAt
      : savedDone?.reviewKey === reviewKey
        ? savedDone.doneAt
        : undefined);
  const forget = useCallback((deleted: string[]) => {
    setDoneNow((d) => Object.fromEntries(Object.entries(d).filter(([k]) => !deleted.includes(k))));
  }, []);
  return { api, doneAt, forget };
}
