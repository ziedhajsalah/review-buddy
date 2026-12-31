import type { ResolvedChapter } from "@review-buddy/core/types";
import { useId } from "react";
import type { ChapterFiles } from "../hooks/useChapterFiles.ts";
import { changedFileCount } from "../lib/rounds.ts";
import { cn } from "../lib/utils.ts";
import { DiffStat } from "./DiffStat.tsx";
import { Button } from "./ui/button.tsx";
import { Label } from "./ui/label.tsx";
import { Switch } from "./ui/switch.tsx";

/** A chapter's files in the sidebar, with the controls that filter them. */
export function ChapterFileList({
  chapter,
  list,
  changed,
  lastRound,
  viewed,
  anyExpanded,
  onToggleAllCollapsed,
  onFile,
}: {
  chapter: ResolvedChapter;
  list: ChapterFiles;
  changed: ReadonlySet<string> | null;
  /** The previous round's number; undefined on a first round. */
  lastRound?: number;
  viewed: ReadonlySet<string>;
  anyExpanded: boolean;
  onToggleAllCollapsed: () => void;
  onFile: (path: string) => void;
}) {
  const { files, filter, setFilter, hideViewed, setHideViewed, onlyChanged, setOnlyChanged } = list;
  const hideViewedId = useId();
  const onlyChangedId = useId();
  const changedHere = changed ? changedFileCount(chapter, changed) : 0;
  return (
    <>
      <div className="mt-6 mb-2 flex items-center justify-between gap-2">
        <h2 className="font-mono text-[0.66rem] font-medium uppercase tracking-[0.09em] text-muted-foreground">
          {chapter.files.length} file{chapter.files.length === 1 ? "" : "s"}
        </h2>
        <Button
          variant="ghost"
          size="xs"
          onClick={onToggleAllCollapsed}
          title="Collapse or expand all files (⇧ ;)"
          className="text-muted-foreground"
        >
          {anyExpanded ? "Collapse all" : "Expand all"}
        </Button>
      </div>
      <input
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
        placeholder="Filter files…"
        className="mb-2 w-full rounded-md border border-border bg-background px-2.5 py-1.5 font-mono text-xs"
      />
      <div className="mb-2 flex items-center gap-1.5 px-0.5">
        <Switch id={hideViewedId} size="sm" checked={hideViewed} onCheckedChange={setHideViewed} />
        <Label
          htmlFor={hideViewedId}
          className="cursor-pointer text-xs font-normal text-muted-foreground"
        >
          Hide viewed files
        </Label>
      </div>
      {changed && (
        <div className="mb-2 flex items-center gap-1.5 px-0.5">
          <Switch
            id={onlyChangedId}
            size="sm"
            checked={onlyChanged}
            onCheckedChange={setOnlyChanged}
          />
          <Label
            htmlFor={onlyChangedId}
            className="cursor-pointer text-xs font-normal text-muted-foreground"
          >
            Only changed since last round
            {changedHere > 0 && ` (${changedHere})`}
          </Label>
        </div>
      )}
      <ul className="space-y-0.5">
        {files.map((f) => {
          const slash = f.path.lastIndexOf("/");
          return (
            <li key={f.path}>
              <button
                type="button"
                onClick={() => onFile(f.path)}
                title={f.path}
                className="flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-xs transition-colors hover:bg-background"
              >
                {/* The name first, then its folder (cut first when space
                        runs out): two index.ts files must not look the same. */}
                <span
                  className={cn(
                    "flex min-w-0 items-baseline gap-1.5 font-mono",
                    viewed.has(f.path) && "opacity-50",
                  )}
                >
                  <span className="max-w-full shrink-0 truncate">
                    {viewed.has(f.path) ? "✓ " : ""}
                    {f.path.slice(slash + 1)}
                  </span>
                  {slash > 0 && (
                    <span className="min-w-0 truncate text-[0.68rem] text-muted-foreground">
                      {f.path.slice(0, slash)}
                    </span>
                  )}
                </span>
                <span className="flex shrink-0 items-center gap-1.5">
                  {changed?.has(f.path) && (
                    <span
                      className="text-[0.62rem] text-primary"
                      title={`Changed since round ${lastRound}`}
                    >
                      changed
                    </span>
                  )}
                  <DiffStat additions={f.additions} deletions={f.deletions} />
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </>
  );
}
