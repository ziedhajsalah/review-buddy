/** Display settings: the defaults, and what they mean for @pierre/diffs. */
import type { FileDiffOptions, LineDiffTypes } from "@pierre/diffs";
import type { DisplaySettings } from "@review-buddy/core/types";

export const DEFAULT_SETTINGS: DisplaySettings = {
  layout: "unified",
  theme: "auto",
  changeIndicator: "classic",
  granularity: "word",
  wrap: false,
  lineNumbers: true,
  backgrounds: true,
};

export function granularityToLineDiffType(
  granularity: DisplaySettings["granularity"],
): LineDiffTypes {
  return granularity === "line" ? "none" : granularity;
}

/** GitHub-flavored themes; "auto" lets @pierre/diffs follow prefers-color-scheme. */
export const THEME = { dark: "github-dark", light: "github-light" } as const;

/** Translate our DisplaySettings into @pierre/diffs render options. */
export function toDiffOptions(s: DisplaySettings): FileDiffOptions<undefined> {
  return {
    diffStyle: s.layout,
    diffIndicators: s.changeIndicator,
    lineDiffType: granularityToLineDiffType(s.granularity),
    overflow: s.wrap ? "wrap" : "scroll",
    disableLineNumbers: !s.lineNumbers,
    disableBackground: !s.backgrounds,
    hunkSeparators: "line-info",
    // Syntax highlighting runs in the worker pool (ReviewWorkerPoolProvider);
    // these options control layout/labels only — tokenization stays off-thread.
    theme: THEME,
    ...(s.theme === "auto" ? {} : { themeType: s.theme }),
  };
}
