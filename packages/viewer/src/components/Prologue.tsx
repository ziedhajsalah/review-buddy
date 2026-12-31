import type { ResolvedReview } from "@review-buddy/core/types";
import { type ReactNode, useState } from "react";
import { findFocusFile } from "../lib/focusFile.ts";
import { cn } from "../lib/utils.ts";
import { Markdown } from "./Markdown.tsx";

type Tab = "prologue" | "description";

/** Two tabs: the agent's prologue, and the pull request's own description. */
export function Prologue({
  review,
  onOpenFile,
}: {
  review: ResolvedReview;
  /** Open a chapter (by position) at a file: the review focus. */
  onOpenFile: (position: number, file: string) => void;
}) {
  const [tab, setTab] = useState<Tab>("prologue");
  const { pr, prologue, chapters } = review;
  const focus = findFocusFile(chapters, prologue.review_focus.file);
  return (
    <>
      <div className="mb-4 flex gap-1 border-b border-border">
        <TabButton active={tab === "prologue"} onClick={() => setTab("prologue")}>
          AI Prologue
        </TabButton>
        <TabButton active={tab === "description"} onClick={() => setTab("description")}>
          Description
        </TabButton>
      </div>

      {tab === "prologue" ? (
        <section className="space-y-5">
          <Block heading="Why">
            <Markdown value={prologue.why} />
          </Block>
          <Block heading="What">
            <Markdown value={prologue.what} />
          </Block>
          <Block heading="Key changes">
            <ul className="space-y-1.5">
              {prologue.key_changes.map((k) => (
                <li key={k.headline} className="leading-relaxed">
                  <span className="font-semibold">{k.headline}</span>
                  <span className="text-muted-foreground">
                    {" — "}
                    <Markdown value={k.detail} variant="inline" className="inline" />
                  </span>
                </li>
              ))}
            </ul>
          </Block>
          {/* The one thing to read first: the warm counterweight to the
              otherwise pine-and-grey page, with a pine spine. */}
          <div className="rounded-xl border border-rb-focus-border border-l-[3px] border-l-primary bg-rb-focus-bg px-4 py-3.5">
            <h3 className="mb-1.5 font-mono text-[0.66rem] font-medium uppercase tracking-[0.09em] text-rb-focus-label">
              Review focus
            </h3>
            <p className="text-[0.95rem] leading-relaxed text-rb-focus-fg">
              <Markdown value={prologue.review_focus.summary} variant="inline" className="inline" />{" "}
              {focus ? (
                <button
                  type="button"
                  onClick={() => onOpenFile(focus.position, focus.path)}
                  title={`Open in chapter ${chapters[focus.position]?.index}`}
                  className="mt-1.5 block text-left font-mono text-xs text-rb-focus-fg/80 underline decoration-rb-focus-fg/30 underline-offset-2 hover:decoration-current"
                >
                  {prologue.review_focus.file} →
                </button>
              ) : (
                <code className="mt-1.5 block font-mono text-xs text-rb-focus-fg/80">
                  {prologue.review_focus.file}
                </code>
              )}
            </p>
          </div>
        </section>
      ) : (
        <section>
          {pr.description ? (
            <Markdown value={pr.description} className="text-sm" />
          ) : (
            <p className="text-muted-foreground">No PR description available.</p>
          )}
        </section>
      )}
    </>
  );
}

function TabButton({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "-mb-px border-b-2 px-3 py-2 font-mono text-[0.7rem] uppercase tracking-[0.08em] transition",
        active
          ? "border-primary text-foreground"
          : "border-transparent text-muted-foreground hover:text-foreground",
      )}
    >
      {children}
    </button>
  );
}

function Block({ heading, children }: { heading: string; children: ReactNode }) {
  return (
    <div>
      <h3 className="mb-1.5 font-mono text-[0.66rem] font-medium uppercase tracking-[0.09em] text-muted-foreground">
        {heading}
      </h3>
      <div className="text-[0.98rem] leading-[1.6]">{children}</div>
    </div>
  );
}
