/** The reviewer's answers to findings, kept in the browser (what they are: lib/findings.ts). */
import {
  type FindingAnswer,
  type FindingDecision,
  MAX_FINDING_REASON,
} from "@review-buddy/core/types";
import { useCallback, useMemo } from "react";
import { useReviewApi } from "../api/review-api.tsx";
import { isAnswer } from "../lib/findings.ts";
import { reviewStorageKey } from "./chapterFileSet.ts";
import { parseStored, usePersistedState } from "./usePersistedState.ts";

const answersKey = (reviewKey: string) => reviewStorageKey("findings", reviewKey);

/** This review's answers, read once (the Overview, the Done check). */
export function readFindingAnswers(reviewKey: string): FindingAnswer[] {
  try {
    return parseStored<unknown[]>(localStorage.getItem(answersKey(reviewKey)), []).filter(isAnswer);
  } catch {
    return [];
  }
}

/**
 * This review's answers, with stable callbacks. The array keeps its identity
 * until an answer changes, so `FileDiffCard`'s memo survives a filter
 * keystroke — pass it and the callbacks straight through.
 */
export function useFindingAnswers(): {
  answers: readonly FindingAnswer[];
  /** Answer a finding, replacing any earlier answer to it. */
  answer: (id: string, decision: FindingDecision, reason?: string) => void;
  /** Take the answer back ("Undo"). */
  clearAnswer: (id: string) => void;
} {
  const [stored, setStored] = usePersistedState<unknown[]>(
    answersKey(useReviewApi().reviewKey),
    [],
    "local",
  );
  const answers = useMemo(() => stored.filter(isAnswer), [stored]);
  const answer = useCallback(
    (id: string, decision: FindingDecision, reason?: string) => {
      // Cut as well as trimmed: the server refuses a longer reason, and a
      // whole review must not fail to submit over one that slipped in (an
      // older entry in this browser's storage, say).
      const trimmed = reason?.trim().slice(0, MAX_FINDING_REASON);
      const next: FindingAnswer = { id, decision, ...(trimmed ? { reason: trimmed } : {}) };
      setStored((prev) => [...prev.filter((a) => !(isAnswer(a) && a.id === id)), next]);
    },
    [setStored],
  );
  const clearAnswer = useCallback(
    (id: string) => setStored((prev) => prev.filter((a) => !(isAnswer(a) && a.id === id))),
    [setStored],
  );
  return { answers, answer, clearAnswer };
}
