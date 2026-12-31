/// <reference types="bun-types" />
import { afterEach, expect, test } from "bun:test";
import type { ResolvedFinding } from "@review-buddy/core/types";
import { act, cleanup, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { ReviewApiProvider } from "../api/review-api.tsx";
import { answersToSend, MAX_FINDING_REASON } from "../lib/findings.ts";
import { fakeReviewApi } from "../stories/fixtures.ts";
import { clearReviewFileState } from "./chapterFileSet.ts";
import { readFindingAnswers, useFindingAnswers } from "./useFindingAnswers.ts";

// fakeReviewApi()'s reviewKey is "fake-review".
const KEY = "rb.findings.fake-review";

afterEach(() => {
  cleanup();
  localStorage.removeItem(KEY);
});

const f = (over: Partial<ResolvedFinding>): ResolvedFinding => ({
  id: over.title ?? "x",
  path: "a.ts",
  line: 1,
  side: "new",
  severity: "nit",
  title: "t",
  ...over,
});

const wrapper = ({ children }: { children: ReactNode }) => (
  <ReviewApiProvider api={fakeReviewApi()}>{children}</ReviewApiProvider>
);

const renderAnswers = () => renderHook(() => useFindingAnswers(), { wrapper });

test("answers: fix, dismiss with a reason, replace, undo — persisted per review", () => {
  const { result } = renderAnswers();
  act(() => result.current.answer("f1", "fix"));
  act(() => result.current.answer("f2", "dismiss", "  intentional  "));
  expect(result.current.answers).toEqual([
    { id: "f1", decision: "fix" },
    { id: "f2", decision: "dismiss", reason: "intentional" },
  ]);
  expect(readFindingAnswers("fake-review")).toEqual([...result.current.answers]);

  // Answering again replaces, it does not pile up.
  act(() => result.current.answer("f1", "dismiss", "not worth it"));
  expect(result.current.answers).toEqual([
    { id: "f2", decision: "dismiss", reason: "intentional" },
    { id: "f1", decision: "dismiss", reason: "not worth it" },
  ]);

  act(() => result.current.clearAnswer("f2"));
  expect(result.current.answers).toEqual([
    { id: "f1", decision: "dismiss", reason: "not worth it" },
  ]);
});

test("answers: a blank reason is no reason, and junk in storage is dropped", () => {
  localStorage.setItem(
    KEY,
    JSON.stringify([
      { id: "ok", decision: "fix" },
      { id: "bad", decision: "maybe" },
      { decision: "fix" },
      "nope",
    ]),
  );
  const { result } = renderAnswers();
  expect(result.current.answers).toEqual([{ id: "ok", decision: "fix" }]);
  act(() => result.current.answer("blank", "dismiss", "   "));
  expect(result.current.answers.at(-1)).toEqual({ id: "blank", decision: "dismiss" });
});

test("answers: Done clears them with the rest of the review's state", () => {
  const { result } = renderAnswers();
  act(() => result.current.answer("f1", "fix"));
  expect(localStorage.getItem(KEY)).not.toBeNull();
  clearReviewFileState("fake-review");
  expect(localStorage.getItem(KEY)).toBeNull();
});

test("answers: a reason longer than the server accepts is cut, not sent whole", () => {
  const { result } = renderAnswers();
  act(() => result.current.answer("f1", "dismiss", "r".repeat(MAX_FINDING_REASON + 500)));
  expect(result.current.answers[0]?.reason).toHaveLength(MAX_FINDING_REASON);

  // And one that got into storage some other way is cut before it is sent.
  localStorage.setItem(
    KEY,
    JSON.stringify([{ id: "f1", decision: "dismiss", reason: "r".repeat(9000) }]),
  );
  const { result: reread } = renderAnswers();
  const sent = answersToSend([f({ id: "f1" })], reread.current.answers);
  expect(sent[0]?.reason).toHaveLength(MAX_FINDING_REASON);
});
