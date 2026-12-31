import type { ResolvedChapter, ResolvedFile } from "@review-buddy/core/types";
import { cn } from "../lib/utils.ts";
import { DiffStat } from "./DiffStat.tsx";
import { Markdown } from "./Markdown.tsx";
import { RiskBadge } from "./RiskBadge.tsx";

/** The left pane of a chapter: what it is about, its risk, and its files. */
export function ChapterSidebar({
  chapter,
  files,
  viewed,
  filter,
  onFilter,
  onFile,
}: {
  chapter: ResolvedChapter;
  /** The chapter's files that match `filter`. */
  files: ResolvedFile[];
  viewed: ReadonlySet<string>;
  filter: string;
  onFilter: (filter: string) => void;
  /** A file was picked: show it. */
  onFile: (path: string) => void;
}) {
  return (
    <aside className="w-80 shrink-0 overflow-y-auto border-r border-border bg-card px-5 py-5">
      {/* The chapter spine: an oversized serif numeral beside the title,
              so a chapter reads as a chapter and not as a filter result. The
              "Chapter N of M" counter stays in the top bar, where it was. */}
      <div className="flex items-start gap-3">
        <span aria-hidden className="font-serif text-5xl leading-[0.85] text-muted-foreground">
          {chapter.index}
        </span>
        <h1 className="font-serif text-[1.65rem] font-normal leading-tight tracking-[-0.01em]">
          {chapter.title}
        </h1>
      </div>
      <div className="mt-3.5 mb-2 flex items-center gap-2">
        <RiskBadge risk={chapter.risk} />
        <DiffStat additions={chapter.additions} deletions={chapter.deletions} />
      </div>
      <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
        <span className="font-semibold text-foreground">Risk: </span>
        <Markdown value={chapter.risk_reason} variant="inline" className="inline" />
      </p>
      <div className="mt-3 text-sm">
        <Markdown value={chapter.description} />
      </div>

      <h2 className="mt-6 mb-2 font-mono text-[0.66rem] font-medium uppercase tracking-[0.09em] text-muted-foreground">
        {chapter.files.length} file{chapter.files.length === 1 ? "" : "s"}
      </h2>
      <input
        value={filter}
        onChange={(e) => onFilter(e.target.value)}
        placeholder="Filter files…"
        className="mb-2 w-full rounded-md border border-border bg-background px-2.5 py-1.5 font-mono text-xs"
      />
      <ul className="space-y-0.5">
        {files.map((f) => (
          <li key={f.path}>
            <button
              type="button"
              onClick={() => onFile(f.path)}
              className="flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-xs transition-colors hover:bg-background"
            >
              <span className={cn("truncate font-mono", viewed.has(f.path) && "opacity-50")}>
                {viewed.has(f.path) ? "✓ " : ""}
                {f.path.split("/").pop()}
              </span>
              <DiffStat additions={f.additions} deletions={f.deletions} />
            </button>
          </li>
        ))}
      </ul>
    </aside>
  );
}
