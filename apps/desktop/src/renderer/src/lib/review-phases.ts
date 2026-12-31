import type { ReviewPhase } from "../../../shared/ipc/index.ts";

/** The phases of a review, in order, as the progress view lists them. */
export const PHASES: { phase: ReviewPhase; label: (provider: string) => string; short: string }[] =
  [
    { phase: "github", label: () => "Load the PR from GitHub", short: "loading" },
    { phase: "reading", label: (name) => `${name} reads the diff and the files`, short: "reading" },
    { phase: "writing", label: (name) => `${name} writes the chapters`, short: "writing" },
    { phase: "checking", label: () => "Check the chapters against the diff", short: "checking" },
  ];
