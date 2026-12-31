import type { AgentStatus, ProviderStatus } from "../../../../shared/ipc/index.ts";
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
