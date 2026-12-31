import type { AgentStatus, ProviderId, ProviderSnapshot } from "../../shared/ipc.ts";
import type { SettingsFile } from "../settings-file.ts";
import { type AgentProvider, ProviderError } from "./provider.ts";
import { type ReviewRunOptions, runReview } from "./runner.ts";

export class ProviderRegistry {
  static async load(providers: AgentProvider[], settings: SettingsFile): Promise<ProviderRegistry> {
    const { activeProvider } = await settings.read();
    return new ProviderRegistry(providers, settings, activeProvider);
  }

  private constructor(
    private readonly providers: AgentProvider[],
    private readonly settings: SettingsFile,
    private active: ProviderId = "claude",
  ) {}

  /** Also the validation boundary for IPC and --provider. Never substitute a different CLI. */
  get(id: unknown): AgentProvider {
    const provider = this.providers.find((p) => p.id === id);
    if (!provider) {
      throw new ProviderError(
        `Unknown review provider: ${typeof id === "string" ? id : "invalid ID"}.`,
      );
    }
    return provider;
  }

  /** Even a provider absent from this build must allow a cache lookup. */
  snapshot(): ProviderSnapshot {
    const provider = this.providers.find((p) => p.id === this.active);
    return { providerId: this.active, providerName: provider?.name ?? this.active };
  }

  async select(id: unknown): Promise<AgentStatus> {
    const provider = this.get(id);
    await this.settings.update({ activeProvider: provider.id });
    this.active = provider.id;
    return this.status();
  }

  async status(): Promise<AgentStatus> {
    const providers = await Promise.all(
      this.providers.map(async (provider) => {
        const { id, name, installUrl, binaryName } = provider;
        return { id, name, installUrl, binaryName, ...(await provider.status()) };
      }),
    );
    return { activeProvider: this.active, providers };
  }

  /** A diagnostic override never changes the persisted selection. */
  async runCheck(id: unknown = this.active) {
    const provider = this.get(id);
    return provider.runCheck(await provider.ready());
  }

  runReview(id: ProviderId, options: ReviewRunOptions) {
    return runReview(this.get(id), options);
  }
}
