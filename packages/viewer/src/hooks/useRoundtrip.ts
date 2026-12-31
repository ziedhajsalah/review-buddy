import { useEffect, useState } from "react";
import { useReviewApi } from "../api/review-api.tsx";

/**
 * Whether the verdict, comments and answers go to the agent (the app's
 * config). False until known, and when `needed` is false (then it is not
 * asked for).
 */
export function useRoundtrip(needed = true): boolean {
  const api = useReviewApi();
  const [roundtrip, setRoundtrip] = useState(false);
  useEffect(() => {
    if (!needed) return;
    api
      .getConfig()
      .then((c) => setRoundtrip(c.roundtrip))
      .catch(() => {});
  }, [api, needed]);
  return roundtrip;
}
