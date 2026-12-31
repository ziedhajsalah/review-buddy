import { useState } from "react";

/** What the tool could not place in the diff (review.warnings). Long lists start closed. */
export function ResolutionNotes({ warnings }: { warnings: readonly string[] }) {
  const [warningsOpen, setWarningsOpen] = useState(warnings.length <= 3);
  return (
    <div className="mb-6 rounded-xl border border-rb-focus-border border-l-[3px] border-l-risk-medium bg-rb-focus-bg p-3 text-rb-focus-fg">
      <button
        type="button"
        onClick={() => setWarningsOpen((o) => !o)}
        aria-expanded={warningsOpen}
        className="flex w-full items-center justify-between text-left"
      >
        <span className="text-sm font-medium">
          ⚠ {warnings.length} resolution note{warnings.length === 1 ? "" : "s"}
        </span>
        <span className="text-xs text-muted-foreground">{warningsOpen ? "▾ Hide" : "▸ Show"}</span>
      </button>
      {warningsOpen && (
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted-foreground">
          {warnings.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
