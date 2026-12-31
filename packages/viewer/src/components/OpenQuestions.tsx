import type { OpenQuestion } from "@review-buddy/core/types";
import { Markdown } from "./Markdown.tsx";
import { Button } from "./ui/button.tsx";

/**
 * "Before you read the code": the agent's scope and direction questions, first,
 * so the reviewer can object to the approach before reading every chapter.
 */
export function OpenQuestions({
  questions,
  onRaise,
}: {
  questions: readonly OpenQuestion[];
  onRaise?: (question: OpenQuestion) => void;
}) {
  return (
    <section
      aria-labelledby="rb-open-questions"
      className="mb-6 rounded-xl border border-border border-l-[3px] border-l-risk-medium bg-card px-4 py-3.5"
    >
      <h2
        id="rb-open-questions"
        className="mb-2 font-mono text-[0.66rem] font-medium uppercase tracking-[0.09em] text-muted-foreground"
      >
        Before you read the code
      </h2>
      <ul className="space-y-3">
        {questions.map((q) => (
          <li key={q.question} className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <Markdown value={q.question} variant="inline" className="text-[0.95rem]" />
              {q.context && (
                <Markdown
                  value={q.context}
                  variant="inline"
                  className="mt-0.5 text-sm text-muted-foreground"
                />
              )}
            </div>
            {onRaise && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => onRaise(q)}
                className="shrink-0"
                title="Start a request-changes note with this question"
              >
                Raise with the agent
              </Button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
