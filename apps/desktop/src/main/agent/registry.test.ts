import { afterEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fixtureSource } from "../../fixture/index.ts";
import fixture from "../../fixture/review.json" with { type: "json" };
import type { ModelChoice, ModelOption, ProviderId } from "../../shared/ipc/index.ts";
import { ReviewCache, ReviewStore } from "../reviews/index.ts";
import { type AgentProvider, ProviderError } from "./provider.ts";
import { ProviderRegistry } from "./registry.ts";
import { ReviewJobs } from "./review-job.ts";
import { runReview } from "./runner.ts";

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function fake(id: ProviderId, name: string) {
  const binary = { path: `/bin/${id}`, version: "1.0.0" };
  const calls = {
    ready: 0,
    prompts: [] as string[],
    choices: [] as (ModelChoice | undefined)[],
    missing: false,
  };
  const status = async () => ({
    ...binary,
    state: calls.missing ? ("missing" as const) : ("ok" as const),
    checkedAt: new Date().toISOString(),
    chosen: false,
  });
  const provider: AgentProvider = {
    id,
    name,
    binaryName: id,
    installUrl: "https://example.org/",
    windowsFilter: { name, extensions: ["exe"] },
    status,
    check: status,
    choose: status,
    ready: async () => {
      calls.ready++;
      if (calls.missing) throw new ProviderError(`${name} is missing.`);
      return binary;
    },
    runReview: async ({ prompt, tools, choice }) => {
      calls.choices.push(choice);
      calls.prompts.push(prompt);
      await tools.find((t) => t.name === "submit_review")!.execute(fixture.agent);
      return {};
    },
    runCheck: async (binary) => ({ ok: true, answer: binary.path, durationMs: 1 }),
  };
  return { provider, calls };
}

const PR = "octo/repo#1";
const headSha = "b".repeat(40);

async function setup() {
  const dir = mkdtempSync(join(tmpdir(), "rb-providers-"));
  dirs.push(dir);
  let activeProvider: ProviderId | undefined;
  const settings = {
    read: async () => ({ activeProvider }),
    update: async (next: { activeProvider: ProviderId }) => {
      activeProvider = next.activeProvider;
    },
  };
  const claude = fake("claude", "Claude Code");
  const codex = fake("codex", "Codex");
  const open = async (available = [claude.provider, codex.provider]) => {
    const providers = await ProviderRegistry.load(available, settings);
    const cache = new ReviewCache(join(dir, "reviews"));
    await cache.load();
    const store = new ReviewStore({ cache, reopen: fixtureSource });
    const jobs = new ReviewJobs({
      store,
      providers,
      systemPrompt: "test",
      maxRunning: 1,
      open: async (ref) => ({
        ...fixtureSource(),
        ref,
        headSha,
        baseSha: "a".repeat(40),
        files: async () => [],
      }),
    });
    return { providers, jobs, store };
  };
  return { claude, codex, open, ...(await open()) };
}

test("selection persists, and invalid or unregistered IDs cannot change it", async () => {
  const { providers, open } = await setup();
  expect((await providers.status()).activeProvider).toBe("claude");
  expect((await providers.select("codex")).activeProvider).toBe("codex");
  for (const id of [null, {}, "constructor", "antigravity", "/bin/claude"]) {
    await expect(providers.select(id)).rejects.toThrow(ProviderError);
  }
  expect((await open()).providers.snapshot()).toEqual({
    providerId: "codex",
    providerName: "Codex",
  });
});

test("agent-check uses the selected CLI unless overridden, and never changes settings", async () => {
  const { providers, open } = await setup();
  await providers.select("codex");
  expect((await providers.runCheck()).answer).toBe("/bin/codex");
  expect((await providers.runCheck("claude")).answer).toBe("/bin/claude");
  await expect(providers.runCheck("unknown")).rejects.toThrow(ProviderError);
  expect((await open()).providers.snapshot().providerId).toBe("codex");
});

test("a provider absent from this build still permits cache hits and never falls back", async () => {
  const { jobs, providers, open, claude } = await setup();
  jobs.start(PR);
  await jobs.whenIdle();
  await providers.select("codex");
  const next = await open([claude.provider]);
  next.jobs.start(PR);
  await next.jobs.whenIdle();
  expect(next.jobs.jobs()[0]).toMatchObject({ state: "done", cached: true });
  next.jobs.start(PR, { fresh: true });
  await next.jobs.whenIdle();
  expect(next.jobs.jobs()[1]).toMatchObject({
    state: "failed",
    providerId: "codex",
    errorKind: "provider",
  });
  expect(claude.calls.ready).toBe(1);
});

test("a settings change cannot reroute a queued PR", async () => {
  const { jobs, providers, claude, codex } = await setup();
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const submit = claude.provider.runReview;
  claude.provider.runReview = async (run) => {
    await gate;
    return submit(run);
  };
  jobs.start(PR);
  expect(jobs.start("octo/repo#2")).toMatchObject({
    state: "queued",
    providerId: "claude",
    providerName: "Claude Code",
  });
  await providers.select("codex");
  expect(jobs.start("octo/repo#3")).toMatchObject({
    state: "queued",
    providerId: "codex",
    providerName: "Codex",
  });
  release();
  await jobs.whenIdle();
  expect(jobs.jobs().map((j) => j.state)).toEqual(["done", "done", "done"]);
  expect(claude.calls.prompts.map((p) => p.split(":")[0])).toEqual([
    "Review pull request octo/repo#1",
    "Review pull request octo/repo#2",
  ]);
  expect(codex.calls.prompts).toHaveLength(1);
  expect(codex.calls.prompts[0]).toContain("octo/repo#3");
});

test("a saved head skips ready across restarts, fresh uses only the active CLI and preserves commit state", async () => {
  const { jobs, store, providers, claude, codex, open } = await setup();
  jobs.start(PR);
  await jobs.whenIdle();
  const key = jobs.jobs()[0]!.reviewKey!;
  expect((await store.getReview(key)).meta.generatedBy).toBe("claude");
  const doneAt = await store.markDone(key);
  const posted = {
    verdict: "comment" as const,
    login: "octo",
    postedAt: doneAt,
    url: "https://github.com/octo/repo/pull/1",
  };
  await store.markPosted(key, posted);
  codex.calls.missing = true;
  await providers.select("codex");
  const next = await open();
  next.jobs.start(PR);
  await next.jobs.whenIdle();
  expect(next.jobs.jobs()[0]).toMatchObject({
    state: "done",
    reviewKey: key,
    cached: true,
    savedProvider: { providerId: "claude", providerName: "Claude Code" },
  });
  expect(codex.calls.ready).toBe(0);
  next.jobs.start(PR, { fresh: true });
  await next.jobs.whenIdle();
  expect(next.jobs.jobs()[1]).toMatchObject({
    state: "failed",
    errorKind: "provider",
    error: "Codex is missing.",
  });
  expect(codex.calls.ready).toBe(1);
  expect(claude.calls.ready).toBe(1);
  codex.calls.missing = false;
  next.jobs.start(PR, { fresh: true });
  await next.jobs.whenIdle();
  expect(next.jobs.jobs()[2]).toMatchObject({ state: "done", providerId: "codex", reviewKey: key });
  const saved = (await open()).store;
  expect(saved.saved()).toHaveLength(1);
  expect(saved.saved()[0]).toMatchObject({
    reviewKey: key,
    provider: { providerId: "codex", providerName: "Codex" },
    doneAt,
    posted,
  });
  expect((await saved.getReview(key)).meta.generatedBy).toBe("codex");
});

test("a raw provider's last valid submission survives a later error, without streaming or telemetry", async () => {
  const { provider } = fake("codex", "Codex");
  provider.runReview = async ({ tools, onModel }) => {
    const submit = tools.find((t) => t.name === "submit_review")!;
    await submit.execute(fixture.agent);
    onModel("actual-model");
    const second = structuredClone(fixture.agent);
    second.chapters[0]!.title = "Corrected";
    await submit.execute(second);
    await submit.execute(null);
    throw new Error("process exited");
  };
  const result = await runReview(provider, {
    label: PR,
    source: fixtureSource(),
    systemPrompt: "test",
  });
  expect(result).toMatchObject({
    ok: true,
    submissions: 2,
    model: "actual-model",
    error: "process exited",
  });
  expect(result.review?.meta.generatedBy).toBe("actual-model");
  expect(result.review?.chapters[0]?.title).toBe("Corrected");
  expect(result.turns).toBeUndefined();
  expect(result.costUsd).toBeUndefined();
});

test("provider timeout aborts the transport and reports an unfinished review", async () => {
  const { provider } = fake("codex", "Codex");
  provider.runReview = ({ abortController }) =>
    new Promise((resolve) => {
      abortController.signal.addEventListener("abort", () => resolve({}));
    });
  const result = await runReview(provider, {
    label: PR,
    source: fixtureSource(),
    systemPrompt: "test",
    timeoutMs: 10,
  });
  expect(result).toMatchObject({ ok: false, errorKind: "agent" });
  expect(result.error).toContain("timed out");
});

test("model defaults and overrides belong to the queued provider, including effort limits", async () => {
  const { jobs, providers, claude, codex, open } = await setup();
  const models: ModelOption[] = [
    {
      value: "opus",
      displayName: "Opus",
      supportedEffortLevels: ["low", "medium"],
    },
  ];
  claude.provider.models = {
    catalog: { known: () => models, list: async () => ({ models, fallback: false }) },
    default: { get: async () => ({ model: "opus", effort: "low" }), set: async () => ({}) },
  };
  const submit = claude.provider.runReview;
  claude.provider.runReview = async (run) => {
    run.onModel("claude-opus");
    return submit(run);
  };
  jobs.start("octo/repo#2");
  jobs.start(PR, { effort: "max" });
  const status = await providers.select("codex");
  expect(status.providers.map((p) => p.supportsModels)).toEqual([true, false]);
  jobs.start("octo/repo#3", { model: "opus", effort: "max" });
  await jobs.whenIdle();
  expect(claude.calls.choices).toEqual([
    { model: "opus", effort: "low" },
    { model: "opus", effort: "medium" },
  ]);
  expect(codex.calls.choices).toEqual([undefined]);
  expect(jobs.jobs()[2]?.effort).toBeUndefined();
  const next = await open();
  next.jobs.start(PR);
  await next.jobs.whenIdle();
  expect(next.jobs.jobs()[0]).toMatchObject({
    providerId: "codex",
    cached: true,
    savedProvider: { providerId: "claude", providerName: "Claude Code" },
    model: "claude-opus",
    effort: "medium",
  });
  next.jobs.start(PR, { fresh: true });
  await next.jobs.whenIdle();
  expect(next.store.newestFor(PR)).toEqual({
    providerName: "Codex",
    headSha,
    reviewKey: `${PR}@${headSha.slice(0, 12)}`,
  });
});
