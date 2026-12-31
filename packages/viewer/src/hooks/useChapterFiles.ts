import type { ResolvedChapter } from "@review-buddy/core/types";
import { useState } from "react";
import { usePersistedState } from "./usePersistedState.ts";

/** Which of a chapter's files show: the text filter, "hide viewed", "only changed". */
export function useChapterFiles({
  chapter,
  changed,
  viewed,
  keep,
}: {
  chapter: ResolvedChapter;
  /** Paths changed since the last round; null on a first round. */
  changed: ReadonlySet<string> | null;
  viewed: ReadonlySet<string>;
  /** Files the two switches do not hide. */
  keep: readonly (string | undefined)[];
}) {
  const [filter, setFilter] = useState("");
  // A preference, so a cookie: the plugin serves each review on a new port,
  // and localStorage is per port while cookies are per host.
  const [hideViewed, setHideViewed] = usePersistedState("rb.hideViewed", false, "cookie");
  // On by default (the rest were read last round), and not a preference, so it
  // is not kept.
  const [onlyChanged, setOnlyChanged] = useState(true);

  /** The files the text filter matches. */
  const matching = filter
    ? chapter.files.filter((f) => f.path.toLowerCase().includes(filter.toLowerCase()))
    : chapter.files;
  const shown = (path: string) =>
    keep.includes(path) ||
    ((!hideViewed || !viewed.has(path)) && (!onlyChanged || !changed || changed.has(path)));

  return {
    filter,
    setFilter,
    hideViewed,
    setHideViewed,
    onlyChanged,
    setOnlyChanged,
    matching,
    /** The files to show, in the chapter's order. */
    files: matching.filter((f) => shown(f.path)),
    /** "Only changed" is on and none of the matching files changed. */
    noneChanged: onlyChanged && changed !== null && !matching.some((f) => changed.has(f.path)),
  };
}

export type ChapterFiles = ReturnType<typeof useChapterFiles>;
