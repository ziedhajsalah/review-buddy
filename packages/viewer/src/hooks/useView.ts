import { useCallback, useEffect, useState } from "react";
import { hashOfView, OVERVIEW, type View, viewFromHash } from "../lib/view.ts";

/**
 * The current view and a `navigate` that changes it. With `inHash`, the view
 * starts from the URL hash, each navigation is a new history entry, and Back /
 * Forward (popstate) bring the view along. Off: plain state, the URL untouched
 * (the desktop app shows many reviews in one window, so a hash would outlive
 * the review it was for).
 */
export function useView(inHash: boolean): readonly [View, (next: View) => void] {
  const [view, setView] = useState<View>(() => (inHash ? viewFromHash(location.hash) : OVERVIEW));

  useEffect(() => {
    if (!inHash) return;
    const onPopState = () => setView(viewFromHash(location.hash));
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [inHash]);

  const navigate = useCallback(
    (next: View) => {
      setView(next);
      if (!inHash) return;
      const hash = hashOfView(next);
      if (hash !== location.hash) {
        history.pushState(null, "", `${location.pathname}${location.search}${hash}`);
      }
    },
    [inHash],
  );

  return [view, navigate] as const;
}
