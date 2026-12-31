import type { ChapterFiles } from "../hooks/useChapterFiles.ts";
import { Button } from "./ui/button.tsx";

/** Why the diff pane is empty, and how to get the files back. */
export function NoFiles({ list, lastRound }: { list: ChapterFiles; lastRound?: number }) {
  const { matching, filter, noneChanged, setOnlyChanged, setHideViewed } = list;
  if (matching.length === 0) {
    return (
      <p className="p-8 text-center text-sm text-muted-foreground">No files match “{filter}”.</p>
    );
  }
  if (noneChanged) {
    return (
      <p className="p-8 text-center text-sm text-muted-foreground">
        No file here changed since round {lastRound}.{" "}
        <Button variant="link" onClick={() => setOnlyChanged(false)} className="h-auto p-0">
          Show all files
        </Button>
      </p>
    );
  }
  return (
    <p className="p-8 text-center text-sm text-muted-foreground">
      All {matching.length} file{matching.length === 1 ? " is" : "s are"} viewed.{" "}
      <Button variant="link" onClick={() => setHideViewed(false)} className="h-auto p-0">
        Show them
      </Button>
    </p>
  );
}
