import { afterAll, describe, expect, test } from "bun:test";
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { BinaryStatus } from "../../shared/ipc/index.ts";
import {
  ANTIGRAVITY_MIN_VERSION,
  AntigravityCli,
  antigravityCandidates,
  checkAntigravityCli,
  parseAntigravityVersion,
} from "./antigravity-cli.ts";

const NOW = () => new Date("2026-10-27T12:00:00Z");

describe("antigravityCandidates", () => {
  test("PATH first, then the usual install folders", () => {
    const list = antigravityCandidates("darwin", { PATH: "/usr/bin:/custom/bin" }, "/Users/me");
    expect(list).toEqual([
      "/usr/bin/agy",
      "/custom/bin/agy",
      "/Users/me/.local/bin/agy",
      "/opt/homebrew/bin/agy",
      "/usr/local/bin/agy",
    ]);
  });

  test("relative PATH entries are skipped", () => {
    const list = antigravityCandidates(
      "linux",
      { PATH: ".:node_modules/.bin:/usr/bin:bin" },
      "/home/me",
    );
    expect(list[0]).toBe("/usr/bin/agy");
    expect(list.every((p) => p.startsWith("/"))).toBe(true);
    const win = antigravityCandidates("win32", { Path: ".;tools;C:\\Tools" }, "C:\\Users\\me");
    expect(win).toEqual(["C:\\Tools\\agy.exe", "C:\\Users\\me\\.local\\bin\\agy.exe"]);
  });

  test("no duplicates", () => {
    const list = antigravityCandidates(
      "linux",
      { PATH: "/usr/local/bin:/home/me/.local/bin" },
      "/home/me",
    );
    expect(new Set(list).size).toBe(list.length);
  });

  test("Windows: agy.exe, PATH with ';', then %USERPROFILE%\\.local\\bin", () => {
    const list = antigravityCandidates(
      "win32",
      { Path: "C:\\Tools;C:\\Bin", USERPROFILE: "C:\\Users\\me" },
      "C:\\ignored",
    );
    expect(list).toEqual([
      "C:\\Tools\\agy.exe",
      "C:\\Bin\\agy.exe",
      "C:\\Users\\me\\.local\\bin\\agy.exe",
    ]);
  });
});

test("parseAntigravityVersion reads `agy --version`", () => {
  expect(parseAntigravityVersion("1.6.7\n")).toBe("1.6.7");
  expect(parseAntigravityVersion("  2.0.10 (Antigravity CLI)")).toBe("2.0.10");
  expect(parseAntigravityVersion("agy 1.7.0\n")).toBe("1.7.0");
  for (const bad of ["", "2.1.311 (Claude Code)", "gh version 2.1.0", "v1.6.7", "Antigravity"]) {
    expect(parseAntigravityVersion(bad)).toBeNull();
  }
});

describe.skipIf(process.platform === "win32")("checkAntigravityCli with fake agy scripts", () => {
  const root = mkdtempSync(join(tmpdir(), "rb-agy-cli-"));
  afterAll(() => rmSync(root, { recursive: true, force: true }));
  let n = 0;
  const fake = (script: string, mode = 0o755) => {
    const dir = join(root, String(n++));
    mkdirSync(dir);
    const path = join(dir, "agy");
    writeFileSync(path, `#!/bin/sh\n${script}\n`);
    chmodSync(path, mode);
    return { dir, path };
  };
  const home = join(root, "home");
  const check = (dirs: string[], chosen?: string) =>
    checkAntigravityCli({
      minVersion: ANTIGRAVITY_MIN_VERSION,
      chosen,
      platform: "linux",
      env: { PATH: dirs.join(":") },
      home,
      now: NOW,
    });

  test("ok: version, path, checkedAt", async () => {
    const good = fake('echo "1.6.7"');
    expect(await check([good.dir])).toEqual({
      state: "ok",
      path: good.path,
      version: "1.6.7",
      minVersion: ANTIGRAVITY_MIN_VERSION,
      chosen: false,
      checkedAt: "2026-10-27T12:00:00.000Z",
    });
  });

  test("not found: says what to do and where it looked", async () => {
    const status = await check([join(root, "nothing-here")]);
    expect(status.state).toBe("missing");
    expect(status.message).toBe(
      "Review Buddy uses your Antigravity. Install it, then press Check again.",
    );
    expect(status.searched).toContain(join(root, "nothing-here", "agy"));
    expect(status.searched).toContain(join(home, ".local", "bin", "agy"));
  });

  test("too old: reports version, minVersion, and `agy update`", async () => {
    const old = fake('echo "1.5.0"');
    const status = await check([old.dir]);
    expect(status).toMatchObject({ state: "too-old", version: "1.5.0", path: old.path });
    expect(status.message).toContain("agy update");
  });

  test("an old one first in PATH, a good one later: picks the good one", async () => {
    const old = fake('echo "1.5.0"');
    const good = fake('echo "1.6.7"');
    expect(await check([old.dir, good.dir])).toMatchObject({ state: "ok", path: good.path });
  });

  test("broken: another program, failing binary, non-executable", async () => {
    const other = fake('echo "2.1.311 (Claude Code)"');
    expect(await check([other.dir])).toMatchObject({ state: "broken", path: other.path });
    const failing = fake('echo "boom" >&2; exit 2');
    expect((await check([failing.dir])).message).toContain("boom");
    const nonExec = fake('echo "1.6.7"', 0o644);
    expect(await check([nonExec.dir])).toMatchObject({ state: "broken" });
  });

  test("a chosen binary is the only one checked", async () => {
    const good = fake('echo "1.6.7"');
    const old = fake('echo "1.4.0"');
    expect(await check([good.dir], old.path)).toMatchObject({
      state: "too-old",
      path: old.path,
      chosen: true,
    });
    const gone = join(root, "gone", "agy");
    const status = await check([good.dir], gone);
    expect(status).toMatchObject({ state: "missing", chosen: true, searched: [gone] });
    expect(status.message).toContain(gone);
  });

  test("rejects relative chosen path and non-.exe chosen path on Windows", async () => {
    expect(
      await checkAntigravityCli({
        minVersion: ANTIGRAVITY_MIN_VERSION,
        chosen: "relative/agy",
        platform: "linux",
        now: NOW,
      }),
    ).toMatchObject({ state: "broken", chosen: true });
    expect(
      await checkAntigravityCli({
        minVersion: ANTIGRAVITY_MIN_VERSION,
        chosen: "C:\\Tools\\agy.cmd",
        platform: "win32",
        now: NOW,
      }),
    ).toMatchObject({ state: "broken", chosen: true });
  });
});

describe("AntigravityCli", () => {
  const status = (state: BinaryStatus["state"], path?: string): BinaryStatus => ({
    state,
    path,
    version: state === "ok" ? "1.6.7" : undefined,
    minVersion: ANTIGRAVITY_MIN_VERSION,
    chosen: false,
    message: state === "ok" ? undefined : `${state}: fix it`,
    checkedAt: NOW().toISOString(),
  });

  const setup = (states: BinaryStatus[]) => {
    let chosenPath: string | undefined;
    const seen: (string | undefined)[] = [];
    const cli = new AntigravityCli({
      minVersion: ANTIGRAVITY_MIN_VERSION,
      chosen: {
        get: async () => chosenPath,
        set: async (path) => {
          chosenPath = path;
        },
      },
      check: async ({ chosen }) => {
        seen.push(chosen);
        return states.shift() ?? status("missing");
      },
    });
    return { cli, seen };
  };

  test("caches status, deduplicates concurrent checks, and throws ProviderError when not ready", async () => {
    const { cli, seen } = setup([status("ok", "/a/agy"), status("too-old", "/a/agy")]);
    await Promise.all([cli.check(), cli.check(), cli.status()]);
    expect(seen).toHaveLength(1);
    expect((await cli.status()).path).toBe("/a/agy");

    const error = await cli.ready().catch((e: Error & { kind?: string }) => e);
    expect(error).toMatchObject({ message: "too-old: fix it", kind: "provider" });
    expect(seen).toHaveLength(2);
  });

  test("choose updates path and undefined resumes searching", async () => {
    const { cli, seen } = setup([status("ok", "/mine/agy"), status("ok", "/a/agy")]);
    await cli.choose("/mine/agy");
    await cli.choose(undefined);
    expect(seen).toEqual(["/mine/agy", undefined]);
  });
});
