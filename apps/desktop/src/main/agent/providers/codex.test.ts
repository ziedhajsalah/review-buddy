import { afterEach, describe, expect, test } from "bun:test";
import {
  chmodSync,
  copyFileSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fixtureSource } from "../../../fixture/index.ts";
import fixture from "../../../fixture/review.json" with { type: "json" };
import type { ProviderId } from "../../../shared/ipc/index.ts";
import { checkBinary } from "../cli-binary.ts";
import { ProviderRegistry } from "../registry.ts";
import { type ReviewRunOptions, runReview } from "../runner.ts";
import { CodexProvider, codexCli } from "./codex.ts";

test("Codex searches absolute PATH entries, then the usual install locations", async () => {
  expect(
    codexCli.candidates("darwin", { PATH: ".:bin:/custom:/usr/local/bin" }, "/home/me"),
  ).toEqual([
    "/custom/codex",
    "/usr/local/bin/codex",
    "/home/me/.local/bin/codex",
    "/opt/homebrew/bin/codex",
  ]);
  expect(
    codexCli.candidates("win32", { Path: ".;C:\\bin", USERPROFILE: "C:\\me" }, "ignored"),
  ).toEqual(["C:\\bin\\codex.exe", "C:\\me\\.local\\bin\\codex.exe"]);
  for (const chosen of ["C:\\bin\\codex.cmd", "relative.exe"]) {
    const result = await checkBinary(codexCli, {
      platform: "win32",
      minVersion: "0.179.0",
      chosen,
    });
    expect(result.state).toBe("broken");
  }
  expect(codexCli.parseVersion("codex-cli 0.179.0-alpha.1")).toBeNull();
});

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

async function fake(mode: string, version = "0.179.0") {
  const dir = mkdtempSync(join(tmpdir(), "rb codex-"));
  dirs.push(dir);
  const path = join(dir, "codex.mjs");
  copyFileSync(join(import.meta.dirname, "../fake-codex.mjs"), path);
  chmodSync(path, 0o755);
  writeFileSync(
    join(dir, "scenario.json"),
    JSON.stringify({ mode, version, agent: fixture.agent }),
  );
  let chosenPath: string | undefined = path;
  const chosen = {
    get: async () => chosenPath,
    set: async (next: string | undefined) => {
      chosenPath = next;
    },
  };
  let activeProvider: ProviderId | undefined;
  const settings = {
    read: async () => ({ activeProvider }),
    update: async (next: { activeProvider: ProviderId }) => {
      activeProvider = next.activeProvider;
    },
  };
  const provider = new CodexProvider(chosen);
  const phases: string[] = [];
  return {
    provider,
    settings,
    path,
    phases,
    review: (overrides: Partial<ReviewRunOptions> = {}) =>
      runReview(provider, {
        label: "octocat/private#42",
        systemPrompt: "Desktop prompt",
        source: fixtureSource(),
        onProgress: ({ phase }) => phases.push(phase),
        ...overrides,
      }),
    traffic: () =>
      readFileSync(join(dir, "traffic"), "utf8")
        .trim()
        .split("\n")
        .map((line) => JSON.parse(line)),
    assertStopped: () => {
      const pid = Number(readFileSync(join(dir, "pid"), "utf8"));
      expect(() => process.kill(pid, 0)).toThrow();
    },
  };
}

describe.skipIf(process.platform === "win32")("Codex app-server over stdio", () => {
  test("discovers the first compatible CLI on PATH", async () => {
    const old = await fake("review", "0.178.0");
    const current = await fake("review", "0.180.0");
    const folders = [dirname(old.path), dirname(current.path)];
    for (const folder of folders) symlinkSync("codex.mjs", join(folder, "codex"));
    const status = await checkBinary(codexCli, {
      minVersion: "0.179.0",
      env: { PATH: folders.join(":") },
    });
    expect(status).toMatchObject({
      state: "ok",
      chosen: false,
      path: join(dirname(current.path), "codex"),
      version: "0.180.0",
    });
  });

  test("rejects versions before 0.179.0, including a chosen executable", async () => {
    const cli = await fake("review", "0.178.99");
    expect(await cli.provider.status()).toMatchObject({
      state: "too-old",
      chosen: true,
      path: cli.path,
    });
    expect(await cli.review()).toMatchObject({ ok: false, errorKind: "provider" });
  });

  test("one isolated review uses the shared tools, including validation and anchor retry", async () => {
    const cli = await fake("review");
    const result = await cli.review();
    expect(result).toMatchObject({
      ok: true,
      model: "test-model",
      turns: 1,
      warnings: [],
      submissions: 2,
    });
    expect(result.review?.meta.generatedBy).toBe("test-model");
    expect(cli.phases).toContain("reading");
    expect(cli.phases).toContain("writing");
    expect(cli.phases).toContain("checking");
    const traffic = cli.traffic();
    expect(traffic.slice(0, 5).map((rpc) => rpc.method)).toEqual([
      "initialize",
      "initialized",
      "account/read",
      "thread/start",
      "turn/start",
    ]);
    expect(traffic[0].params.capabilities.experimentalApi).toBe(true);
    const params = traffic[3].params;
    expect(params).toMatchObject({
      isolatedDynamicTools: true,
      ephemeral: true,
      environments: [],
      baseInstructions: "Desktop prompt",
    });
    expect(params.developerInstructions.trim()).toBeTruthy();
    expect(params.dynamicTools.map((tool: { name: string }) => tool.name)).toEqual([
      "get_pr_diff",
      "read_file",
      "submit_review",
    ]);
    for (const tool of params.dynamicTools) {
      expect(tool.type).toBe("function");
      expect(tool.deferLoading).toBeUndefined();
      expect(tool.description).toBeTruthy();
      expect(tool.inputSchema.type).toBe("object");
    }
    expect(traffic[4].params.threadId).toBe("thread-1");
    expect(traffic[4].params.input[0].text).toContain(fixture.pr.title);
    const replies = traffic.slice(5);
    expect(replies.map((rpc) => rpc.id)).toEqual([1, 2, 3, 4, 5]);
    expect(replies.map((rpc) => rpc.result.success)).toEqual([true, true, false, true, true]);
    const texts = replies.map((rpc) => {
      expect(rpc.result.contentItems[0].type).toBe("inputText");
      return rpc.result.contentItems[0].text;
    });
    expect(texts[0]).toContain(fixture.diff);
    expect(texts[1]).toContain("src/retry.ts (head)");
    expect(texts[3]).toContain("fixes");
    expect(texts[4]).toContain("every anchor matched");
    cli.assertStopped();
  });

  for (const mode of [
    "no-flag",
    "false-flag",
    "persistent",
    "environment",
    "sources",
    "no-sources",
    "no-ephemeral",
    "no-environments",
    "early",
    "foreign-thread",
  ]) {
    test(`${mode}: no PR data or turn before isolation`, async () => {
      const cli = await fake(mode);
      expect(await cli.review()).toMatchObject({ ok: false, errorKind: "provider" });
      const traffic = JSON.stringify(cli.traffic());
      for (const secret of [
        "turn/start",
        "octocat/private",
        fixture.pr.title,
        fixture.pr.description,
        "diff --git",
      ]) {
        expect(traffic).not.toContain(secret);
      }
      expect(cli.phases).not.toContain("checking");
      cli.assertStopped();
    });
  }

  for (const mode of [
    "before-turn",
    "wrong-thread",
    "wrong-turn",
    "wrong-event",
    "foreign-turn",
    "wrong-item",
    "unknown",
    "approval",
    "namespaced",
    "exit",
    "auth",
  ]) {
    test(`${mode}: rejects unexpected requests, events and failures`, async () => {
      const cli = await fake(mode);
      const result = await cli.review();
      expect(result).toMatchObject({ ok: false, errorKind: "provider" });
      expect(JSON.stringify(cli.traffic())).not.toContain("diff --git");
      if (mode === "auth") expect(result.error).toContain("codex login");
      cli.assertStopped();
    });
  }

  test("a model change before submission updates attribution", async () => {
    const cli = await fake("reroute");
    const result = await cli.review();
    expect(result.model).toBe("new-model");
    expect(result.review?.meta.generatedBy).toBe("new-model");
  });

  test("keeps the last valid submission after a process failure", async () => {
    const cli = await fake("late-exit");
    expect(await cli.review()).toMatchObject({ ok: true, warnings: [], submissions: 2 });
  });

  for (const mode of ["nothing", "interrupted"]) {
    test(`${mode}: incomplete runs are agent failures`, async () => {
      expect(await (await fake(mode)).review()).toMatchObject({ ok: false, errorKind: "agent" });
    });
  }

  test("abort terminates a live server", async () => {
    const cli = await fake("hang");
    const controller = new AbortController();
    const result = await cli.review({
      signal: controller.signal,
      onProgress: ({ step }) => {
        if (step.includes("test-model")) controller.abort();
      },
    });
    expect(result).toMatchObject({ ok: false, errorKind: "stopped" });
    cli.assertStopped();
  });

  test("timeout terminates a hung server", async () => {
    const cli = await fake("hang");
    expect(await cli.review({ timeoutMs: 1500 })).toMatchObject({ ok: false, errorKind: "agent" });
    expect(cli.traffic().at(-1).method).toBe("turn/start");
    cli.assertStopped();
  });

  test("registry reports supportsModels: false and ignores Claude model/effort choices", async () => {
    const cli = await fake("review");
    const registry = await ProviderRegistry.load([cli.provider], cli.settings);
    const status = await registry.status();
    expect(status.providers).toMatchObject([{ id: "codex", supportsModels: false }]);
    const result = await registry.runReview("codex", {
      label: "octocat/private#42",
      systemPrompt: "Desktop prompt",
      source: fixtureSource(),
      choice: { model: "opus", effort: "max" },
    });
    expect(result).toMatchObject({ ok: true, model: "test-model" });
    expect(result.effort).toBeUndefined();
    expect(cli.traffic()[3].params).not.toHaveProperty("model");
    expect(cli.traffic()[3].params).not.toHaveProperty("effort");
    cli.assertStopped();
  });

  for (const mode of ["pong", "wrong-answer", "auth"]) {
    test(`--agent-check --provider=codex checks one tool-free turn and login: ${mode}`, async () => {
      const cli = await fake(mode);
      const registry = await ProviderRegistry.load([cli.provider], cli.settings);
      const result = await registry.runCheck("codex");
      expect(result.ok).toBe(mode === "pong");
      if (mode !== "auth") {
        expect(result.answer).toBe(mode);
        expect(cli.traffic()[3].params.dynamicTools).toEqual([]);
        expect(cli.traffic().filter((rpc) => rpc.method === "turn/start")).toHaveLength(1);
      } else expect(result.error).toContain("codex login");
      cli.assertStopped();
    });
  }
});
