import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { posix, win32 } from "node:path";
import type { BinaryStatus } from "../../shared/ipc/index.ts";
import { ProviderError } from "./provider.ts";

/** Never resolve a CLI relative to the app or a project folder. */
export function cliCandidates(
  command: string,
  platform: string,
  env: Record<string, string | undefined>,
  home: string,
  extra: string[] = [],
): string[] {
  const path = platform === "win32" ? win32 : posix;
  const name = platform === "win32" ? `${command}.exe` : command;
  const dirs = (env.PATH ?? env.Path ?? "").split(path.delimiter);
  if (platform === "win32") {
    dirs.push(path.join(env.USERPROFILE ?? home, ".local", "bin"));
  } else {
    dirs.push(path.join(home, ".local", "bin"), ...extra, "/opt/homebrew/bin", "/usr/local/bin");
  }
  return [...new Set(dirs.filter((d) => path.isAbsolute(d)).map((d) => path.join(d, name)))];
}

export interface CliSpec {
  name: string;
  command: string;
  candidates(platform: string, env: Record<string, string | undefined>, home: string): string[];
  parseVersion(output: string): string | null;
  update: string;
}

/** < 0, 0 or > 0, like a sort function, for "x.y.z" versions. */
export function compareVersions(a: string, b: string): number {
  const pa = a.split(".").map(Number);
  const pb = b.split(".").map(Number);
  for (let i = 0; i < 3; i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

export interface RunResult {
  stdout: string;
  /** Could not run it, or it failed (with its stderr). */
  error?: string;
}

/** `<path> --version`, at most 10 s. */
export function runVersion(path: string): Promise<RunResult> {
  return new Promise((resolve) => {
    execFile(
      path,
      ["--version"],
      { timeout: 10_000, windowsHide: true },
      (error, stdout, stderr) => {
        const err = String(stderr).trim();
        resolve({
          stdout: String(stdout),
          error: error ? `${error.message}${err ? `\n${err}` : ""}` : undefined,
        });
      },
    );
  });
}

export interface CheckDeps {
  minVersion?: string;
  /** The executable the user chose in Settings; none: search. */
  chosen?: string;
  platform?: string;
  env?: Record<string, string | undefined>;
  home?: string;
  exists?: (path: string) => boolean;
  run?: (path: string) => Promise<RunResult>;
  now?: () => Date;
}

/** Checks one binary. */
async function checkOne(
  spec: CliSpec,
  path: string,
  deps: { minVersion?: string; run: typeof runVersion },
): Promise<Pick<BinaryStatus, "state" | "version" | "message">> {
  const { stdout, error } = await deps.run(path);
  const version = error ? null : spec.parseVersion(stdout);
  if (!version) {
    const said = (error ?? stdout).trim().slice(0, 500) || "nothing";
    return {
      state: "broken",
      message: `${path} did not answer like ${spec.name} (\`${spec.command} --version\` said: ${said}).`,
    };
  }
  if (deps.minVersion && compareVersions(version, deps.minVersion) < 0) {
    return {
      state: "too-old",
      version,
      message:
        `${spec.name} ${version} is too old for this app (needs ${deps.minVersion} or newer). ` +
        `${spec.update}, then press Check again.`,
    };
  }
  return { state: "ok", version };
}

/**
 * Finds and checks a CLI. With a chosen path, only that one. Without,
 * the first candidate that works; if none works, the first one found says why.
 */
export async function checkBinary(spec: CliSpec, deps: CheckDeps): Promise<BinaryStatus> {
  const exists = deps.exists ?? existsSync;
  const run = deps.run ?? runVersion;
  const checkedAt = (deps.now ?? (() => new Date()))().toISOString();
  const base = { minVersion: deps.minVersion, chosen: deps.chosen !== undefined, checkedAt };
  const platform = deps.platform ?? process.platform;
  if (
    deps.chosen !== undefined &&
    (!(platform === "win32" ? win32 : posix).isAbsolute(deps.chosen) ||
      (platform === "win32" && !/\.exe$/i.test(deps.chosen)))
  ) {
    return {
      ...base,
      state: "broken",
      message: `Choose an absolute path to the ${spec.name} executable.`,
    };
  }
  const searched = deps.chosen
    ? [deps.chosen]
    : spec.candidates(platform, deps.env ?? process.env, deps.home ?? homedir());
  let first: BinaryStatus | undefined;
  for (const path of searched) {
    if (!exists(path)) continue;
    const result = {
      ...base,
      path,
      ...(await checkOne(spec, path, { minVersion: deps.minVersion, run })),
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
        ? `The ${spec.name} you chose is not there any more: ${deps.chosen}. Choose it again, or let the app search for it.`
        : `Review Buddy uses your ${spec.name}. Install it, then press Check again.`,
    }
  );
}

export interface CliDeps {
  minVersion?: string;
  /** The path chosen in Settings (kept in the app settings). */
  chosen: { get(): Promise<string | undefined>; set(path: string | undefined): Promise<void> };
  check?: (deps: CheckDeps) => Promise<BinaryStatus>;
}

/** A local CLI: the last check, and checks on request. */
export class CliBinary {
  #last: BinaryStatus | undefined;
  #running: Promise<BinaryStatus> | undefined;

  constructor(
    private readonly spec: CliSpec,
    private readonly deps: CliDeps,
  ) {}

  /** The last check (one runs if there was none). */
  async status(): Promise<BinaryStatus> {
    return this.#last ?? this.check();
  }

  /** Checks again (calls at the same time share one check). */
  check(): Promise<BinaryStatus> {
    this.#running ??= (async () => {
      try {
        const chosen = await this.deps.chosen.get();
        const options = { minVersion: this.deps.minVersion, chosen };
        this.#last = await (this.deps.check?.(options) ?? checkBinary(this.spec, options));
        return this.#last;
      } finally {
        this.#running = undefined;
      }
    })();
    return this.#running;
  }

  /** Uses this binary from now on (undefined: search again). */
  async choose(path: string | undefined): Promise<BinaryStatus> {
    await this.deps.chosen.set(path);
    // A review may still be checking the previous override.
    await this.#running;
    return this.check();
  }

  /**
   * Before a review: checks again (it may have been updated or removed) and
   * answers with the binary to run, or throws a ProviderError.
   */
  async ready(): Promise<{ path: string; version: string }> {
    const status = await this.check();
    if (status.state !== "ok" || !status.path || !status.version) {
      throw new ProviderError(status.message ?? `${this.spec.name} cannot run.`);
    }
    return { path: status.path, version: status.version };
  }
}
