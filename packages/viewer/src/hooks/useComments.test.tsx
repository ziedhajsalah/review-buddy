/// <reference types="bun-types" />
import { afterEach, expect, test } from "bun:test";
import { act, cleanup, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { ReviewApiProvider } from "../api/review-api.tsx";
import { clearReviewFileState } from "../hooks/chapterFileSet.ts";
import { readComments, useComments } from "../hooks/useComments.ts";
import type { LineComment } from "../lib/comments.ts";
import { fakeReviewApi } from "../stories/fixtures.ts";

// fakeReviewApi()'s reviewKey is "fake-review".
const KEY = "rb.comments.fake-review";

afterEach(() => {
  cleanup();
  localStorage.removeItem(KEY);
});

const comment = (over: Partial<LineComment> = {}): LineComment => ({
  id: "c1",
  chapterIndex: 1,
  path: "src/a.ts",
  side: "new",
  line: 12,
  body: "Why?",
  ...over,
});

test("readComments drops stored entries it cannot show", () => {
  localStorage.setItem(
    KEY,
    JSON.stringify([
      comment(),
      { id: "x", body: "no line" },
      null,
      { ...comment({ id: "c2" }), side: "up" },
    ]),
  );
  expect(readComments("fake-review")).toEqual([comment()]);
});

test("readComments: nothing stored, or not JSON → no comments", () => {
  expect(readComments("fake-review")).toEqual([]);
  localStorage.setItem(KEY, "{oops");
  expect(readComments("fake-review")).toEqual([]);
});

function renderComments() {
  const api = fakeReviewApi();
  return renderHook(() => useComments(), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <ReviewApiProvider api={api}>{children}</ReviewApiProvider>
    ),
  });
}

test("useComments adds, edits and removes, and stores them per review", () => {
  const { result } = renderComments();
  act(() => {
    result.current.add({ chapterIndex: 1, path: "src/a.ts", side: "new", line: 5, body: "One" });
  });
  act(() => {
    result.current.add({ chapterIndex: 2, path: "src/b.ts", side: "old", line: 2, body: "Two" });
  });
  const [one, two] = result.current.comments;
  expect(one?.body).toBe("One");
  expect(two?.body).toBe("Two");
  expect(one?.id).not.toBe(two?.id);

  act(() => {
    result.current.edit(one?.id ?? "", "One, edited");
  });
  act(() => {
    result.current.remove(two?.id ?? "");
  });
  expect(result.current.comments.map((c) => c.body)).toEqual(["One, edited"]);
  expect(readComments("fake-review")).toEqual(result.current.comments);
});

test("useComments starts from what is stored; submitting clears it", () => {
  localStorage.setItem(KEY, JSON.stringify([comment()]));
  const { result } = renderComments();
  expect(result.current.comments).toEqual([comment()]);
  clearReviewFileState("fake-review");
  expect(localStorage.getItem(KEY)).toBeNull();
});
