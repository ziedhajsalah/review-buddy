import { expect, test } from "bun:test";
import { elapsed, formatBytes, timeAgo } from "./format.ts";

test("timeAgo", () => {
  const now = Date.parse("2026-10-27T12:00:00Z");
  expect(timeAgo("2026-10-27T11:59:30Z", now)).toBe("just now");
  expect(timeAgo("2026-10-27T11:15:00Z", now)).toBe("45 minutes ago");
  expect(timeAgo("2026-10-27T09:00:00Z", now)).toBe("3 hours ago");
  expect(timeAgo("2026-10-26T10:00:00Z", now)).toBe("yesterday");
  expect(timeAgo("2026-10-13T12:00:00Z", now)).toBe("2 weeks ago");
  expect(timeAgo("2026-06-27T12:00:00Z", now)).toBe("4 months ago");
  expect(timeAgo("2023-10-27T12:00:00Z", now)).toBe("3 years ago");
  expect(timeAgo("not a date", now)).toBe("");
});

test("elapsed", () => {
  expect(elapsed(0)).toBe("0:00");
  expect(elapsed(7_400)).toBe("0:07");
  expect(elapsed(765_000)).toBe("12:45");
  expect(elapsed(3_723_000)).toBe("1:02:03");
  expect(elapsed(-5)).toBe("0:00");
});

test("formatBytes", () => {
  expect(formatBytes(820)).toBe("820 B");
  expect(formatBytes(14 * 1024 + 100)).toBe("14 KB");
  expect(formatBytes(2.34 * 1024 * 1024)).toBe("2.3 MB");
});
