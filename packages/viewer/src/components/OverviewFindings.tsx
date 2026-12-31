import type { FindingAnswer, FindingDecision, ResolvedFinding } from "@review-buddy/core/types";
import { answersById, findingCounts, openFindings, otherFindings } from "../lib/findings.ts";
import { FindingCard } from "./Finding.tsx";

/**
 * Findings from other tools: the counts, and the ones on files the diff does
 * not have (often pre-existing). The rest show on their lines in the chapters.
 *
 * The "other" ones belong to no chapter, so this is the only place they can be
 * answered — `onAnswer` is omitted with round-trip off, and then every card
 * here is read only, like the ones in the chapters.
 */
export function OverviewFindings({
  findings,
  answers,
  onAnswer,
  onClearAnswer,
}: {
  findings: readonly ResolvedFinding[];
  answers: readonly FindingAnswer[];
  onAnswer?: (id: string, decision: FindingDecision, reason?: string) => void;
  onClearAnswer?: (id: string) => void;
}) {
  const others = otherFindings(findings);
  const answerOf = answersById(answers);
  const open = onAnswer ? openFindings(findings, answers).length : 0;
  return (
    <section
      aria-labelledby="rb-findings"
      className="mt-4 rounded-xl border border-border bg-card px-4 py-3.5"
    >
      <h2
        id="rb-findings"
        className="mb-1 font-mono text-[0.66rem] font-medium uppercase tracking-[0.09em] text-muted-foreground"
      >
        Findings
      </h2>
      <p className="text-sm">{findingCounts(findings)}</p>
      {open > 0 && (
        <p className="mt-0.5 text-xs text-muted-foreground">
          {open} with no answer yet — answer each one with Fix or Dismiss, in its chapter.
        </p>
      )}
      {others.length > 0 && (
        <div className="mt-3">
          <h3 className="mb-1.5 text-xs font-medium text-muted-foreground">
            Other findings — on files this change does not touch
          </h3>
          <div className="flex flex-col gap-2 text-sm">
            {others.map((f) => (
              <FindingCard
                key={f.id}
                finding={f}
                showPath
                answer={answerOf.get(f.id)}
                onAnswer={onAnswer}
                onClearAnswer={onClearAnswer}
              />
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
