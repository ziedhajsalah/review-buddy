import { expect, test } from "bun:test";
import { PHASES } from "./review-phases.ts";

test("the phases are in order", () => {
  expect(PHASES.map((p) => p.phase)).toEqual(["github", "reading", "writing", "checking"]);
});
