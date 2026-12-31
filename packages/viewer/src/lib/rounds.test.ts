/// <reference types="bun-types" />
import { expect, test } from "bun:test";
import type { ResolvedChapter } from "@review-buddy/core/types";
import { fakeResolvedReview, fakeReviewRoundTwo } from "../stories/fixtures.ts";
import {
  changedFileCount,
  changedSinceLastRound,
  firstChapterWith,
  fullyViewedPaths,
} from "./rounds.ts";

const chapter = (index: number, paths: string[]): ResolvedChapter => ({
  index,
  title: `Chapter ${index}`,
  risk: "Low",
  risk_reason: "",
  additions: 0,
  deletions: 0,
  fileCount: paths.length,
  description: "",
  files: paths.map((path) => ({
    path,
    change_type: "modified",
    additions: 1,
    deletions: 0,
    language: "typescript",
    hunks: [],
  })),
});

test("fullyViewedPaths: a file counts only when every chapter that showed it is marked", () => {
  // src/both.ts is in chapters 1 and 2; src/one.ts only in chapter 1.
  const chapters = [chapter(1, ["src/both.ts", "src/one.ts"]), chapter(2, ["src/both.ts"])];
  expect(fullyViewedPaths(chapters, ["1:src/both.ts", "1:src/one.ts"])).toEqual(["src/one.ts"]);
  expect(fullyViewedPaths(chapters, ["1:src/both.ts", "2:src/both.ts"])).toEqual(["src/both.ts"]);
  expect(fullyViewedPaths(chapters, [])).toEqual([]);
});

test("fullyViewedPaths: a stale entry for a path no longer in the diff is ignored", () => {
  expect(fullyViewedPaths([chapter(1, ["src/a.ts"])], ["1:src/a.ts", "1:src/gone.ts"])).toEqual([
    "src/a.ts",
  ]);
});

test("changedSinceLastRound: null on a first round, the changed paths after", () => {
  expect(changedSinceLastRound(fakeResolvedReview)).toBeNull();
  expect([...(changedSinceLastRound(fakeReviewRoundTwo) ?? [])]).toEqual([
    "src/server/auth/middleware.ts",
  ]);
});

test("changedFileCount: counts only the chapter's own files", () => {
  const changed = new Set(["a.ts", "z.ts"]);
  expect(changedFileCount(chapter(1, ["a.ts", "b.ts"]), changed)).toBe(1);
  expect(changedFileCount(chapter(2, ["b.ts"]), changed)).toBe(0);
});

test("firstChapterWith: the first chapter that shows the path, or -1", () => {
  const chapters = [chapter(1, ["a.ts"]), chapter(2, ["b.ts"]), chapter(3, ["b.ts"])];
  expect(firstChapterWith(chapters, "b.ts")).toBe(1);
  expect(firstChapterWith(chapters, "gone.ts")).toBe(-1);
});
