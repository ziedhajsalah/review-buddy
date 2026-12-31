import type { ResolvedFile } from "@review-buddy/core/types";
import { useId, useState } from "react";
import type { MoveMark } from "../lib/moves.ts";
import { DiffStat } from "./DiffStat.tsx";
import { Badge } from "./ui/badge.tsx";
import { Button } from "./ui/button.tsx";
import { Label } from "./ui/label.tsx";
import { Switch } from "./ui/switch.tsx";

const CHANGE_LABEL: Record<ResolvedFile["change_type"], string> = {
  added: "added",
  deleted: "deleted",
  modified: "modified",
  renamed: "renamed",
};

/**
 * A file's name and controls. Stays at the top of the diff pane while the file
 * scrolls under it, so a long file keeps them in view.
 */
export function FileCardHeader({
  file,
  viewed,
  collapsed,
  changedSinceRound,
  moves,
  expanded,
  expandLoading,
  onToggleExpand,
  onViewedChange,
  onSetCollapsed,
}: {
  file: ResolvedFile;
  viewed: boolean;
  collapsed: boolean;
  /** The previous round's number, when this file's diff changed since then. */
  changedSinceRound?: number;
  moves: readonly MoveMark[];
  /** The full file is shown, not only the diff. */
  expanded: boolean;
  expandLoading: boolean;
  onToggleExpand: () => void;
  onViewedChange: (path: string, checked: boolean) => void;
  onSetCollapsed: (path: string, value: boolean) => void;
}) {
  const [copied, setCopied] = useState(false);
  const viewedId = useId();
  const movedLines = (side: MoveMark["side"]) =>
    moves.filter((m) => m.side === side).reduce((n, m) => n + m.move[side].lines, 0);
  const movedIn = movedLines("to");
  const movedOut = movedLines("from");

  const copyName = async () => {
    try {
      await navigator.clipboard.writeText(file.path);
      setCopied(true);
      setTimeout(() => setCopied(false), 1200);
    } catch {
      /* clipboard blocked — ignore */
    }
  };

  return (
    <header className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-border bg-secondary px-3 py-2">
      <div className="flex min-w-0 items-center gap-2">
        <Button
          variant="ghost"
          size="icon-xs"
          onClick={() => onSetCollapsed(file.path, !collapsed)}
          className="shrink-0 font-mono text-xs text-muted-foreground"
          title={collapsed ? "Expand" : "Collapse"}
          aria-label={collapsed ? "Expand file" : "Collapse file"}
        >
          {collapsed ? "▸" : "▾"}
        </Button>
        <span className="truncate font-mono text-[0.78rem]" title={file.path}>
          {file.old_path ? `${file.old_path} → ${file.path}` : file.path}
        </span>
        <Badge
          variant="outline"
          className="shrink-0 rounded px-1.5 py-0.5 font-mono text-[0.6rem] uppercase tracking-[0.06em]"
        >
          {CHANGE_LABEL[file.change_type]}
        </Badge>
        {changedSinceRound !== undefined && (
          <Badge
            variant="outline"
            className="shrink-0 rounded border-primary/40 px-1.5 py-0.5 text-[0.65rem] text-primary"
            title="The agent changed this file since you last reviewed it"
          >
            Changed since round {changedSinceRound}
          </Badge>
        )}
        {moves.length > 0 && (
          <Badge
            variant="outline"
            className="shrink-0 rounded px-1.5 py-0.5 font-mono text-[0.6rem] uppercase tracking-[0.06em]"
            title={
              "Moved lines, marked in the diff: " +
              [
                movedIn > 0 && `${movedIn} of the added lines came from elsewhere`,
                movedOut > 0 && `${movedOut} of the removed lines went elsewhere`,
              ]
                .filter(Boolean)
                .join(", ")
            }
          >
            moved code
          </Badge>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-3">
        <DiffStat additions={file.additions} deletions={file.deletions} />
        <Button variant="ghost" size="xs" onClick={copyName} className="text-muted-foreground">
          {copied ? "copied!" : "copy path"}
        </Button>
        {!file.binary && (
          <Button
            variant="ghost"
            size="xs"
            onClick={onToggleExpand}
            disabled={expandLoading}
            className="text-muted-foreground"
          >
            {expandLoading ? "expanding…" : expanded ? "collapse to diff" : "expand"}
          </Button>
        )}
        <div className="flex items-center gap-1">
          <Switch
            id={viewedId}
            size="sm"
            checked={viewed}
            onCheckedChange={(checked) => onViewedChange(file.path, checked)}
          />
          <Label
            htmlFor={viewedId}
            className="cursor-pointer text-xs font-normal text-muted-foreground"
          >
            viewed
          </Label>
        </div>
      </div>
    </header>
  );
}
