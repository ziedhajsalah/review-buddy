import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@review-buddy/viewer/ui";
import { useState } from "react";
import type { AgentBridge, AgentStatus, ProviderStatus } from "../../shared/ipc.ts";
import { ipcErrorMessage } from "./ReviewRun.tsx";

export function agentBlocked(agent: AgentStatus | null): string | undefined {
  if (!agent) return undefined;
  const status = agent.providers.find((p) => p.id === agent.activeProvider);
  if (!status)
    return `${agent.activeProvider} is unavailable in this build. Choose another provider in Settings.`;
  if (status.state !== "ok") return status.message ?? `${status.name} cannot run. See Settings.`;
}

/** The card's title for a status. */
export function providerTitle(status: ProviderStatus): string {
  switch (status.state) {
    case "ok":
      return `${status.name} ${status.version}`;
    case "missing":
      return status.chosen ? `The chosen ${status.name} is gone` : `${status.name} not found`;
    case "too-old":
      return `${status.name} ${status.version} is too old`;
    case "broken":
      return `${status.name} does not answer`;
  }
}

export function AgentSettings({
  bridge,
  agent,
  onStatus,
}: {
  bridge: AgentBridge;
  agent: AgentStatus | null;
  onStatus: (status: AgentStatus) => void;
}) {
  const status = agent?.providers.find((p) => p.id === agent.activeProvider);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();

  const run = async (step: () => Promise<AgentStatus>) => {
    setBusy(true);
    setError(undefined);
    try {
      onStatus(await step());
    } catch (e) {
      setError(ipcErrorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="mt-6">
      <CardHeader>
        <CardTitle>Review agent</CardTitle>
        <CardDescription>
          New reviews use the selected CLI and its local login. Queued reviews keep their original
          provider.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        {agent ? (
          <label className="flex items-center gap-3">
            Provider
            <select
              className="rounded-md border bg-background px-3 py-1.5"
              disabled={busy}
              value={agent.activeProvider}
              onChange={(event) => {
                const chosen = agent.providers.find((p) => p.id === event.target.value);
                if (chosen) void run(() => bridge.select(chosen.id));
              }}
            >
              {!status ? (
                <option disabled value={agent.activeProvider}>
                  {agent.activeProvider} (unavailable)
                </option>
              ) : null}
              {agent.providers.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <p className="text-muted-foreground">Checking review agents…</p>
        )}
        {status ? (
          <>
            <div role="status" aria-label={`${status.name} status`} className="space-y-1">
              <p className={status.state === "ok" ? "font-medium" : "font-medium text-destructive"}>
                {status.state === "ok" ? "✓ " : null}
                {providerTitle(status)}
              </p>
              {status.minVersion ? (
                <p className="text-muted-foreground">
                  Requires version {status.minVersion} or newer.
                </p>
              ) : null}
              {status.path ? (
                <p className="break-all font-mono text-xs text-muted-foreground">
                  {status.path}
                  {status.chosen ? " (chosen)" : ""}
                </p>
              ) : null}
              {status.message ? <p className="break-words">{status.message}</p> : null}
              {status.state === "missing" && !status.chosen ? (
                <p>
                  <a
                    href={status.installUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="underline underline-offset-4"
                  >
                    How to install {status.name}
                  </a>
                </p>
              ) : null}
              {status.searched?.length ? (
                <details className="text-muted-foreground">
                  <summary className="cursor-pointer select-none">Where the app looked</summary>
                  <ul className="mt-1 space-y-0.5 break-all font-mono text-xs">
                    {status.searched.map((path) => (
                      <li key={path}>{path}</li>
                    ))}
                  </ul>
                </details>
              ) : null}
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => run(() => bridge.check(status.id))}
              >
                Check again
              </Button>
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => run(() => bridge.choose(status.id))}
              >
                Choose…
              </Button>
              {status.chosen ? (
                <Button
                  variant="ghost"
                  disabled={busy}
                  onClick={() => run(() => bridge.search(status.id))}
                >
                  Search for it instead
                </Button>
              ) : null}
            </div>
          </>
        ) : agent ? (
          <p role="alert">{agentBlocked(agent)}</p>
        ) : null}
        {error ? (
          <p role="alert" className="text-destructive">
            {error}
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}
