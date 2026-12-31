import { Button, Card, CardContent, CardHeader, CardTitle } from "@review-buddy/viewer/ui";
import type { ReviewJobStatus } from "../../../../shared/ipc/index.ts";
import { choiceLabel } from "../../../../shared/models/index.ts";
import { elapsed } from "../../lib/format.ts";
import { PHASES } from "../../lib/review-phases.ts";
import { useNow } from "../../lib/use-now.ts";
import { failureHint, failureTitle } from "./failure.ts";

/** One review job that is not done: waiting, running, or why it failed. */
export function RunPanel({
  status,
  ahead,
  onStop,
  onRetry,
  onDismiss,
  retryBlocked,
}: {
  status: ReviewJobStatus;
  /** Jobs that start before this queued one. */
  ahead: number;
  onStop: () => void;
  onRetry: () => void;
  onDismiss: () => void;
  /** Why Try again cannot run (no usable provider, US-21). */
  retryBlocked?: string;
}) {
  const { state } = status;
  const now = useNow(state === "running");
  const time =
    status.startedAt !== undefined ? elapsed((status.endedAt ?? now) - status.startedAt) : "";
  const hint = failureHint(status.errorKind);
  // The model the agent reported once it started, else what was asked for. The
  // names are not looked up here: an alias ("opus") already reads as one.
  const ranWith = choiceLabel([], {
    model: status.model ?? status.requested?.model,
    effort: status.effort ?? status.requested?.effort,
  });
  return (
    <div className="mx-auto max-w-xl px-6 py-10">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-baseline gap-3 font-serif text-2xl font-normal leading-tight">
            <span className="min-w-0 flex-1 break-words">
              {state === "running"
                ? `Reviewing ${status.pr}…`
                : state === "queued"
                  ? `${status.pr} is waiting for ${status.providerName}`
                  : failureTitle(status.errorKind, status.pr, status.providerName)}
            </span>
            {time ? (
              <span className="shrink-0 font-mono text-xs font-normal tabular-nums text-muted-foreground">
                {time}
              </span>
            ) : null}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 text-sm">
          {/* What it runs on, when it is not the default (US-22). */}
          {ranWith ? <p className="text-muted-foreground">Model: {ranWith}</p> : null}
          {state === "running" ? (
            <Phases status={status} />
          ) : state === "queued" ? (
            <p className="text-muted-foreground">
              A few reviews run at a time.{" "}
              {ahead === 1 ? "1 review waits" : `${ahead} reviews wait`} before this one.
            </p>
          ) : (
            <>
              <p role="alert" className="whitespace-pre-wrap break-words text-destructive">
                {status.error}
              </p>
              {hint ? <p className="text-muted-foreground">{hint}</p> : null}
            </>
          )}
          {status.steps.length > 0 ? (
            <details className="text-muted-foreground">
              <summary className="cursor-pointer select-none">
                All steps ({status.steps.length})
              </summary>
              <ol className="mt-2 space-y-0.5 pl-4">
                {status.steps.map((step, i) => (
                  // Steps only grow, so the index is stable.
                  // biome-ignore lint/suspicious/noArrayIndexKey: append-only list
                  <li key={i}>{step}</li>
                ))}
              </ol>
            </details>
          ) : null}
          <div className="flex gap-2">
            {state === "running" ? (
              <Button
                variant="outline"
                className="border-destructive/50 text-destructive hover:bg-destructive/10 hover:text-destructive"
                onClick={onStop}
              >
                Stop
              </Button>
            ) : state === "queued" ? (
              <Button variant="outline" onClick={onStop}>
                Remove from the queue
              </Button>
            ) : (
              <>
                <Button onClick={onRetry} disabled={!!retryBlocked} title={retryBlocked}>
                  Try again
                </Button>
                <Button variant="outline" onClick={onDismiss}>
                  Show the sample review
                </Button>
              </>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

/** The four phases: done, current (with its latest step), still to come. */
function Phases({ status }: { status: ReviewJobStatus }) {
  const current = PHASES.findIndex((p) => p.phase === (status.phase ?? "github"));
  const last = status.steps.at(-1);
  return (
    <>
      {/* The same four phases as the list below, read at a glance. */}
      <div aria-hidden className="flex gap-1">
        {PHASES.map(({ phase }, i) => (
          <span
            key={phase}
            className={
              i <= current
                ? "h-1 flex-1 rounded-full bg-primary"
                : "h-1 flex-1 rounded-full bg-secondary"
            }
          />
        ))}
      </div>
      <ol aria-label="Progress" className="space-y-1">
        {PHASES.map(({ phase, label }, i) => (
          <li
            key={phase}
            aria-current={i === current ? "step" : undefined}
            className={
              i === current
                ? "rounded-lg border bg-secondary px-3 py-2 font-medium"
                : i < current
                  ? "px-3 py-2 text-muted-foreground"
                  : "px-3 py-2 text-muted-foreground/60"
            }
          >
            <span aria-hidden className="inline-block w-5">
              {i < current ? "✓" : i === current ? "●" : "○"}
            </span>
            {label(status.providerName)}
            {i === current && last ? (
              <div className="pl-5 font-mono text-xs font-normal text-muted-foreground">
                {last}…
              </div>
            ) : null}
          </li>
        ))}
      </ol>
    </>
  );
}
