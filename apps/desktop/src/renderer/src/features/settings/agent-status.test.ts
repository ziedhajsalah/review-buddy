import { expect, test } from "bun:test";
import type { ProviderStatus } from "../../../../shared/ipc/index.ts";
import { agentBlocked, providerTitle } from "./agent-status.ts";

const base = {
  id: "claude" as const,
  name: "Claude Code",
  binaryName: "claude",
  installUrl: "https://example.com/",
  minVersion: "2.1.296",
  chosen: false,
  supportsModels: true,
  checkedAt: "2026-10-27T12:00:00.000Z",
};
const ok: ProviderStatus = { ...base, state: "ok", path: "/bin/claude", version: "2.1.311" };

test("agentBlocked: nothing while ok or not checked yet, else main's message", () => {
  expect(agentBlocked(null)).toBeUndefined();
  const blocked = (status: ProviderStatus) =>
    agentBlocked({ activeProvider: status.id, providers: [status] });
  expect(blocked(ok)).toBeUndefined();
  expect(blocked({ ...base, state: "too-old", version: "2.1.200", message: "Update it." })).toBe(
    "Update it.",
  );
  expect(
    agentBlocked({
      activeProvider: "codex",
      providers: [ok, { ...base, id: "codex", name: "Codex", state: "broken" }],
    }),
  ).toBe("Codex cannot run. See Settings.");
  expect(agentBlocked({ activeProvider: "codex", providers: [ok] })).toContain("unavailable");
});

test("providerTitle names each state", () => {
  expect(providerTitle(ok)).toBe("Claude Code 2.1.311");
  expect(providerTitle({ ...base, state: "missing" })).toBe("Claude Code not found");
  expect(providerTitle({ ...base, state: "missing", chosen: true })).toBe(
    "The chosen Claude Code is gone",
  );
  expect(providerTitle({ ...base, state: "too-old", version: "2.1.200" })).toBe(
    "Claude Code 2.1.200 is too old",
  );
  expect(providerTitle({ ...base, state: "broken" })).toBe("Claude Code does not answer");
});
