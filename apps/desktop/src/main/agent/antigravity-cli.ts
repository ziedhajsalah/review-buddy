/**
 * The Antigravity CLI (`agy`) the desktop reviews run: the user's own installed
 * binary, found across absolute PATH entries and the usual install folders (an
 * app launched from the Dock or Start menu does not inherit the shell PATH), or
 * chosen explicitly in Settings.
 *
 * No Electron imports: tested with bun and fake `agy` scripts.
 */
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { posix, win32 } from "node:path";
import type { BinaryStatus } from "../../shared/ipc.ts";
import { compareVersions, type RunResult, runVersion } from "./claude-code.ts";
import { ProviderError } from "./provider.ts";

/**
 * Oldest verified `agy` version with ACP HTTP MCP, `_meta.antigravity.systemPrompt`,
 * and `--include-default-customizations`.
 */
export const ANTIGRAVITY_MIN_VERSION = "1.6.7";

/**
 * Where to look, in order: absolute PATH entries, then the usual install folders.
 * Relative PATH entries (`.` or `node_modules/.bin`) are skipped because the ACP
 * session runs in an isolated temporary directory.
 */
export function antigravityCandidates(
  platform: string,
  env: Record<string, string | undefined>,
  home: string,
): string[] {
  const path = platform === "win32" ? win32 : posix;
  const name = platform === "win32" ? "agy.exe" : "agy";
  const dirs = (env.PATH ?? env.Path ?? "").split(path.delimiter).filter(Boolean);
  if (platform === "win32") {
    dirs.push(path.join(env.USERPROFILE ?? home, ".local", "bin"));
  } else {
    dirs.push(path.join(home, ".local", "bin"), "/opt/homebrew/bin", "/usr/local/bin");
  }
  return [...new Set(dirs.filter((d) => path.isAbsolute(d)).map((d) => path.join(d, name)))];
}

/** `"1.6.7\n"` (or `"1.6.7 (Antigravity)"` / `"agy 1.6.7"`) → `"1.6.7"`; null otherwise. */
export function parseAntigravityVersion(output: string): string | null {
  const m = /^(?:agy\s+)?(\d+\.\d+\.\d+)(?:\s+\(Antigravity[^)]*\))?$/i.exec(output.trim());
  return m ? m[1]! : null;
}

export interface AntigravityCheckDeps {
  minVersion: string;
  /** The `agy` the user chose in Settings; none: search. */
  chosen?: string;
  platform?: string;
  env?: Record<string, string | undefined>;
  home?: string;
  exists?: (path: string) => boolean;
  run?: (path: string) => Promise<RunResult>;
  now?: () => Date;
}

async function checkOne(
  path: string,
  deps: Required<Pick<AntigravityCheckDeps, "minVersion" | "run">>,
): Promise<Pick<BinaryStatus, "state" | "version" | "message">> {
  const { stdout, error } = await deps.run(path);
  const version = error ? null : parseAntigravityVersion(stdout);
  if (!version) {
    const said = (error ?? stdout).trim().slice(0, 500) || "nothing";
    return {
      state: "broken",
      message: `${path} did not answer like Antigravity (\`agy --version\` said: ${said}).`,
    };
  }
  if (compareVersions(version, deps.minVersion) < 0) {
    return {
      state: "too-old",
      version,
      message:
        `Antigravity ${version} is too old for this app (needs ${deps.minVersion} or newer). ` +
        "Run `agy update`, then press Check again.",
    };
  }
  return { state: "ok", version };
}

/**
 * Finds and checks Antigravity CLI (`agy`). With a chosen path, only that one.
 * Without, the first candidate that works; if none works, the first one found
 * says why.
 */
export async function checkAntigravityCli(deps: AntigravityCheckDeps): Promise<BinaryStatus> {
  const exists = deps.exists ?? existsSync;
  const run = deps.run ?? runVersion;
  const checkedAt = (deps.now ?? (() => new Date()))().toISOString();
  const base = { minVersion: deps.minVersion, chosen: deps.chosen !== undefined, checkedAt };
  const searched = deps.chosen
    ? [deps.chosen]
    : antigravityCandidates(
        deps.platform ?? process.platform,
        deps.env ?? process.env,
        deps.home ?? homedir(),
      );
  let first: BinaryStatus | undefined;
  for (const path of searched) {
    if (!exists(path)) continue;
    const result = {
      ...base,
      path,
      ...(await checkOne(path, { minVersion: deps.minVersion, run })),
    };
    if (result.state === "ok") return result;
    first ??= result;
  }
  return (
    first ?? {
      ...base,
      state: "missing",
      searched,
      message: deps.chosen
        ? `The Antigravity binary you chose is not there any more: ${deps.chosen}. Choose it again, or let the app search for it.`
        : "Review Buddy uses your Antigravity CLI (`agy`). Install it and run `agy login`, then press Check again.",
    }
  );
}

export interface AntigravityCliDeps {
  minVersion: string;
  chosen: { get(): Promise<string | undefined>; set(path: string | undefined): Promise<void> };
  check?: (deps: AntigravityCheckDeps) => Promise<BinaryStatus>;
}

/** The app's Antigravity CLI: cached last status and deduplicated checks. */
export class AntigravityCli {
  #last: BinaryStatus | undefined;
  #running: Promise<BinaryStatus> | undefined;

  constructor(protected readonly deps: AntigravityCliDeps) {}

  async status(): Promise<BinaryStatus> {
    return this.#last ?? this.check();
  }

  check(): Promise<BinaryStatus> {
    this.#running ??= (async () => {
      try {
        const chosen = await this.deps.chosen.get();
        this.#last = await (this.deps.check ?? checkAntigravityCli)({
          minVersion: this.deps.minVersion,
          chosen,
        });
        return this.#last;
      } finally {
        this.#running = undefined;
      }
    })();
    return this.#running;
  }

  async choose(path: string | undefined): Promise<BinaryStatus> {
    await this.deps.chosen.set(path);
    await this.#running;
    return this.check();
  }

  async ready(): Promise<{ path: string; version: string }> {
    const status = await this.check();
    if (status.state !== "ok" || !status.path || !status.version) {
      throw new ProviderError(status.message ?? "Antigravity cannot run.");
    }
    return { path: status.path, version: status.version };
  }
}
