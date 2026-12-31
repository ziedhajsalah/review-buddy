/**
 * Running the user's git: where to find it, its version, its environment and
 * its progress. `clones.ts` decides what to run.
 */
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { posix, win32 } from "node:path";

/** GIT_CONFIG_COUNT / GIT_CONFIG_KEY_n came in git 2.31 (2021). */
export const MIN_GIT_VERSION = "2.31.0";
/** A diff larger than this is refused (the viewer could not show it anyway). */
const MAX_DIFF_BYTES = 256 * 1024 * 1024;

/** Where git may be: the PATH (absolute folders only), then the usual folders. */
export function gitCandidates(platform: string, env: Record<string, string | undefined>): string[] {
  const path = platform === "win32" ? win32 : posix;
  const name = platform === "win32" ? "git.exe" : "git";
  const dirs = (env.PATH ?? env.Path ?? "").split(path.delimiter).filter((d) => path.isAbsolute(d));
  if (platform === "win32") {
    for (const base of [env.ProgramFiles, env["ProgramFiles(x86)"], env.LOCALAPPDATA]) {
      if (base) dirs.push(path.join(base, "Git", "cmd"));
    }
    if (env.LOCALAPPDATA) dirs.push(path.join(env.LOCALAPPDATA, "Programs", "Git", "cmd"));
  } else {
    dirs.push("/usr/bin", "/opt/homebrew/bin", "/usr/local/bin");
  }
  return [...new Set(dirs.map((d) => path.join(d, name)))];
}

/** Every git found, in search order (the first new enough one is used). */
export function findGits(
  platform: string = process.platform,
  env: Record<string, string | undefined> = process.env,
  exists: (path: string) => boolean = existsSync,
): string[] {
  return gitCandidates(platform, env).filter(exists);
}

/** "git version 2.43.0" (or "2.43.0.windows.1") → "2.43.0"; null for anything else. */
export function parseGitVersion(output: string): string | null {
  return /^git version (\d+\.\d+\.\d+)/.exec(output.trim())?.[1] ?? null;
}

export function versionAtLeast(version: string, min: string): boolean {
  const a = version.split(".").map(Number);
  const b = min.split(".").map(Number);
  for (let i = 0; i < 3; i++) {
    if (a[i]! !== b[i]!) return a[i]! > b[i]!;
  }
  return true;
}

/**
 * The environment with more git config entries, added after any
 * GIT_CONFIG_KEY_n the environment already has (they stay in force).
 */
export function gitConfigEnv(
  base: Record<string, string | undefined>,
  entries: [key: string, value: string][],
): Record<string, string | undefined> {
  const count = Number.parseInt(base.GIT_CONFIG_COUNT ?? "0", 10);
  const first = Number.isSafeInteger(count) && count > 0 ? count : 0;
  const env: Record<string, string | undefined> = {
    ...base,
    GIT_CONFIG_COUNT: String(first + entries.length),
  };
  entries.forEach(([key, value], i) => {
    env[`GIT_CONFIG_KEY_${first + i}`] = key;
    env[`GIT_CONFIG_VALUE_${first + i}`] = value;
  });
  return env;
}

/** The header git sends to github.com with the token (as actions/checkout does). */
export function authHeader(token: string): string {
  return `AUTHORIZATION: basic ${Buffer.from(`x-access-token:${token}`).toString("base64")}`;
}

/** "Receiving objects:  45% (12/27), 1.2 MiB | …" → what and how far, or null. */
export function parseProgress(line: string): { what: string; percent: number } | null {
  const m = /^(?:remote: )?([A-Z][a-z]+ objects|Resolving deltas):\s+(\d{1,3})%/.exec(line.trim());
  return m ? { what: m[1]!.toLowerCase(), percent: Number(m[2]) } : null;
}

export interface GitRunOptions {
  cwd?: string;
  env: Record<string, string | undefined>;
  signal?: AbortSignal;
  /** Each line git writes to stderr (progress lines end in \r). */
  onStderrLine?: (line: string) => void;
}

/** Runs git; resolves with stdout, rejects with git's last words. */
export type GitRun = (git: string, args: string[], options: GitRunOptions) => Promise<string>;

export const runGit: GitRun = (git, args, options) =>
  new Promise((resolve, reject) => {
    if (options.signal?.aborted) return reject(new Error("stopped"));
    const child = spawn(git, args, {
      cwd: options.cwd,
      env: options.env as NodeJS.ProcessEnv,
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    });
    const out: Buffer[] = [];
    let outBytes = 0;
    let err = "";
    let partial = "";
    let failed: Error | undefined;
    const abort = () => {
      failed ??= new Error("stopped");
      child.kill();
    };
    options.signal?.addEventListener("abort", abort, { once: true });
    child.stdout.on("data", (chunk: Buffer) => {
      outBytes += chunk.length;
      if (outBytes > MAX_DIFF_BYTES) {
        failed ??= new Error(`git answered more than ${MAX_DIFF_BYTES / 1024 / 1024} MB.`);
        child.kill();
        return;
      }
      out.push(chunk);
    });
    child.stderr.on("data", (chunk: Buffer) => {
      const text = partial + chunk.toString("utf8");
      const lines = text.split(/[\r\n]/);
      partial = lines.pop() ?? "";
      for (const line of lines) {
        if (line) options.onStderrLine?.(line);
      }
      err = (err + chunk.toString("utf8")).slice(-4000);
    });
    child.on("error", (e) => {
      failed ??= e;
    });
    child.on("close", (code) => {
      options.signal?.removeEventListener("abort", abort);
      if (failed) return reject(failed);
      if (code !== 0) {
        const last = err
          .split(/[\r\n]+/)
          .map((l) => l.trim())
          .filter(Boolean)
          .slice(-3)
          .join(" ");
        return reject(new Error(last || `git exited with ${code}`));
      }
      resolve(Buffer.concat(out).toString("utf8"));
    });
  });
