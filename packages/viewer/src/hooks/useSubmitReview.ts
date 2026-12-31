import type { DoneResult } from "@review-buddy/core/types";
import { useState } from "react";
import type { ReviewApi } from "../api/review-api.tsx";
import { clearReviewFileState } from "./chapterFileSet.ts";

/** Sends Done (or a verdict) once at a time, and what became of it. */
export function useSubmitReview(
  api: ReviewApi,
  { onMarkedDone, onSubmitted }: { onMarkedDone?: () => void; onSubmitted?: () => void },
) {
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  // afterDone "keep": done, but the review stays open (desktop).
  const [doneHere, setDoneHere] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const submit = async (result: DoneResult = {}) => {
    setSubmitting(true);
    setSubmitError(null);
    try {
      await api.done(result);
      if (api.afterDone === "keep") {
        setDoneHere(true);
        onMarkedDone?.();
      } else {
        clearReviewFileState(api.reviewKey);
        setSubmitted(true);
        onSubmitted?.();
      }
    } catch (e) {
      setSubmitError(String(e));
    } finally {
      setSubmitting(false);
    }
  };

  return { submit, submitting, submitted, doneHere, submitError };
}

export type ReviewSubmission = ReturnType<typeof useSubmitReview>;
