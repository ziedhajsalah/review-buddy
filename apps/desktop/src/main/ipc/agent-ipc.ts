import { IPC } from "../../shared/ipc/index.ts";
import type { AgentProvider, ProviderRegistry } from "../agent/index.ts";
import { handle } from "./handle.ts";

/** Validate IDs against registered adapters. Only the native dialog can supply a path. */
export function registerAgentIpc(
  providers: ProviderRegistry,
  choosePath: (provider: AgentProvider) => Promise<string | undefined>,
  isTrusted: (url: string) => boolean,
): void {
  handle(IPC.agentStatus, isTrusted, () => providers.status());
  handle(IPC.agentSelect, isTrusted, (id) => providers.select(id));
  handle(IPC.agentCheck, isTrusted, async (id) => {
    await providers.get(id).check();
    return providers.status();
  });
  handle(IPC.agentChoose, isTrusted, async (id) => {
    const provider = providers.get(id);
    const path = await choosePath(provider);
    if (path) await provider.choose(path);
    return providers.status();
  });
  handle(IPC.agentSearch, isTrusted, async (id) => {
    await providers.get(id).choose(undefined);
    return providers.status();
  });
  handle(
    IPC.agentModels,
    isTrusted,
    (id, refresh) =>
      providers.get(id).models?.catalog.list(refresh) ?? { models: [], fallback: false },
  );
  handle(IPC.agentChoice, isTrusted, (id) => providers.get(id).models?.default.get() ?? {});
  handle(
    IPC.agentSetChoice,
    isTrusted,
    (id, choice) => providers.get(id).models?.default.set(choice) ?? {},
  );
}
