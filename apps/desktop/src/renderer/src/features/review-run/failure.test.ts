import { expect, test } from "bun:test";
import { failureHint, failureTitle } from "./failure.ts";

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
