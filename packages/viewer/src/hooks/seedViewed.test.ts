/// <reference types="bun-types" />
import { afterEach, expect, test } from "bun:test";
import type { ResolvedReview } from "@review-buddy/core/types";
import { seedViewedFromRound } from "../hooks/seedViewed.ts";
import { fullyViewedPaths } from "../lib/rounds.ts";
import { fakeResolvedReview, fakeReviewRoundTwo } from "../stories/fixtures.ts";

const VIEWED_KEY = "rb.viewed.r2";

afterEach(() => localStorage.removeItem(VIEWED_KEY));

test("seedViewedFromRound: the carried-over paths are marked in every chapter that shows them", () => {
  const marked = seedViewedFromRound(fakeReviewRoundTwo, "r2");
  expect(marked.sort()).toEqual([
    "src/example.ts",
    "src/jobs/backoff.ts",
    "src/server/auth/session.ts",
  ]);
  const entries = JSON.parse(localStorage.getItem(VIEWED_KEY) ?? "[]") as string[];
  expect(entries).toContain("1:src/example.ts");
  expect(entries).toContain("2:src/server/auth/session.ts");
  expect(entries).toContain("3:src/jobs/backoff.ts");
  // The file the agent changed is not marked: it is new work.
  expect(entries.some((e) => e.endsWith("src/server/auth/middleware.ts"))).toBe(false);
  // And the viewer reads it back as viewed over the whole review.
  expect(fullyViewedPaths(fakeReviewRoundTwo.chapters, entries).sort()).toEqual(marked.sort());
});

test("seedViewedFromRound: a first round seeds nothing", () => {
  expect(seedViewedFromRound(fakeResolvedReview, "r2")).toEqual([]);
  expect(localStorage.getItem(VIEWED_KEY)).toBeNull();
});

test("seedViewedFromRound: a path the new chapters do not have is simply dropped", () => {
  const review: ResolvedReview = {
    ...fakeResolvedReview,
    round: { number: 2, changedPaths: [], viewedPaths: ["src/vanished.ts"], previousComments: [] },
  };
  expect(seedViewedFromRound(review, "r2")).toEqual([]);
  expect(localStorage.getItem(VIEWED_KEY)).toBeNull();
});

test("seedViewedFromRound: it only seeds — a reload never overwrites the reviewer's own marks", () => {
  localStorage.setItem(VIEWED_KEY, JSON.stringify(["1:src/example.ts"]));
  expect(seedViewedFromRound(fakeReviewRoundTwo, "r2")).toEqual([]);
  expect(JSON.parse(localStorage.getItem(VIEWED_KEY) ?? "[]")).toEqual(["1:src/example.ts"]);
});

test("seedViewedFromRound: an emptied list is the reviewer's too, and stands", () => {
  // They unmarked everything, then reloaded: nothing is marked again for them.
  localStorage.setItem(VIEWED_KEY, "[]");
  expect(seedViewedFromRound(fakeReviewRoundTwo, "r2")).toEqual([]);
  expect(localStorage.getItem(VIEWED_KEY)).toBe("[]");
});
