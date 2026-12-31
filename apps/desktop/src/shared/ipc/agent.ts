import type { ModelsBridge } from "./models.ts";
export const PROVIDER_IDS = ["claude", "codex", "antigravity"] as const;
export type ProviderId = (typeof PROVIDER_IDS)[number];

export interface ProviderMetadata {
  id: ProviderId;
  name: string;
  installUrl: string;
  binaryName: string;
}

export interface BinaryStatus {
  state: "ok" | "missing" | "too-old" | "broken";
  path?: string;
  version?: string;
  minVersion?: string;
  chosen: boolean;
  searched?: string[];
  message?: string;
  checkedAt: string;
}

export type ProviderStatus = ProviderMetadata & BinaryStatus & { supportsModels: boolean };

export interface AgentStatus {
  activeProvider: ProviderId;
  providers: ProviderStatus[];
}

/** Main accepts registered IDs only. Only its native dialog can supply a path. */
export interface AgentBridge extends ModelsBridge {
  status(): Promise<AgentStatus>;
  select(id: ProviderId): Promise<AgentStatus>;
  check(id: ProviderId): Promise<AgentStatus>;
  choose(id: ProviderId): Promise<AgentStatus>;
  search(id: ProviderId): Promise<AgentStatus>;
}

export interface ProviderSnapshot {
  providerId: ProviderId;
  providerName: string;
}
