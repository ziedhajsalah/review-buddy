import { expect, test } from "bun:test";
import { join } from "node:path";
import { config } from "./config.ts";

test("roundtrip: on by default, off only when turned off", () => {
  expect(config.roundtrip({})).toBe(true);
  for (const on of ["", "1", "true", "yes", "on"]) {
    expect(config.roundtrip({ REVIEW_BUDDY_ROUNDTRIP: on })).toBe(true);
  }
  for (const off of ["0", "false", "off", "no", " OFF ", "False"]) {
    expect(config.roundtrip({ REVIEW_BUDDY_ROUNDTRIP: off })).toBe(false);
  }
});

test("roundsDir: the state dir when set, the home folder otherwise", () => {
  expect(config.roundsDir({ REVIEW_BUDDY_STATE_DIR: "/state" })).toBe(join("/state", "rounds"));
  expect(config.roundsDir({ REVIEW_BUDDY_STATE_DIR: "  " })).toContain(
    join(".review-buddy", "rounds"),
  );
  expect(config.roundsDir({})).toContain(join(".review-buddy", "rounds"));
});
