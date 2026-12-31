import { Button } from "@review-buddy/viewer/ui";
import { type FormEvent, useState } from "react";

/**
 * The top bar's "review this PR" box: any PR, by reference or URL. `blocked`
 * says why no review can run (no usable Claude Code, US-21).
 */
export function PrForm({
  onStart,
  blocked,
}: {
  onStart: (pr: string) => Promise<boolean>;
  blocked?: string;
}) {
  const [value, setValue] = useState("");
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void onStart(value.trim()).then((started) => {
      if (started) setValue("");
    });
  };
  return (
    <form className="flex min-w-0 items-center gap-2" onSubmit={submit}>
      <input
        aria-label="Pull request"
        spellCheck={false}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder="owner/repo#123 or PR URL"
        className="h-8 w-72 min-w-0 rounded-lg border bg-background px-2.5 font-mono text-[0.72rem] outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
      />
      <Button
        type="submit"
        variant="outline"
        size="sm"
        className="text-xs"
        disabled={value.trim() === "" || !!blocked}
        title={blocked}
      >
        Review
      </Button>
    </form>
  );
}
