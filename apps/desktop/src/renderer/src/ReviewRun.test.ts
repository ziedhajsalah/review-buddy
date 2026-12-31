import { expect, test } from "bun:test";
import { elapsed, failureHint, failureTitle, ipcErrorMessage, PHASES } from "./ReviewRun.tsx";

test("ipcErrorMessage drops Electron's wrapper", () => {
  expect(
    ipcErrorMessage(
      new Error("Error invoking remote method 'review:start': Error: A review is already running."),
    ),
  ).toBe("A review is already running.");
  expect(ipcErrorMessage(new Error("plain"))).toBe("plain");
  expect(ipcErrorMessage("text")).toBe("text");
});

test("elapsed", () => {
  expect(elapsed(0)).toBe("0:00");
  expect(elapsed(7_400)).toBe("0:07");
  expect(elapsed(765_000)).toBe("12:45");
  expect(elapsed(3_723_000)).toBe("1:02:03");
  expect(elapsed(-5)).toBe("0:00");
});

test("a failure is named by what failed", () => {
  const pr = "octo/repo#7";
  expect(failureTitle("github", pr, "Codex")).toBe("Could not read octo/repo#7 from GitHub");
  expect(failureTitle("too-large", pr, "Codex")).toBe(
    "octo/repo#7 is too large for the GitHub API, and the local copy failed",
  );
  expect(failureTitle("provider", pr, "Codex")).toBe("Codex could not review octo/repo#7");
  expect(failureTitle("stopped", pr, "Codex")).toBe("The review of octo/repo#7 was stopped");
  expect(failureTitle("agent", pr, "Codex")).toBe("Codex did not finish the review of octo/repo#7");
  expect(failureTitle(undefined, pr, "Codex")).toBe(failureTitle("agent", pr, "Codex"));
  expect(failureHint("too-large")).toContain("with git, from a local copy");
  expect(failureHint("provider")).toBeUndefined();
});

test("the phases are in order", () => {
  expect(PHASES[1]!.label("Codex")).toBe("Codex reads the diff and the files");
  expect(PHASES.map((p) => p.phase)).toEqual(["github", "reading", "writing", "checking"]);
});
