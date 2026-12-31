/**
 * The Antigravity CLI (`agy`) the desktop reviews run: the user's own installed
 * binary, found across absolute PATH entries and the usual install folders (an
 * app launched from the Dock or Start menu does not inherit the shell PATH), or
 * chosen explicitly in Settings.
 *
 * No Electron imports: tested with bun and fake `agy` scripts.
 */
import {
  type CheckDeps,
  CliBinary,
  type CliDeps,
  checkBinary,
  cliCandidates,
} from "./cli-binary.ts";

/**
 * Oldest verified `agy` version with ACP HTTP MCP, `_meta.antigravity.systemPrompt`,
 * and `--include-default-customizations`.
 */
export const ANTIGRAVITY_MIN_VERSION = "1.6.7";

export type AntigravityCliDeps = CliDeps & { minVersion: string };
export { compareVersions } from "./cli-binary.ts";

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
  return cliCandidates("agy", platform, env, home);
}

/** `"1.6.7\n"` (or `"1.6.7 (Antigravity)"` / `"agy 1.6.7"`) → `"1.6.7"`; null otherwise. */
export function parseAntigravityVersion(output: string): string | null {
  const m = /^(?:agy\s+)?(\d+\.\d+\.\d+)(?:\s+\(Antigravity[^)]*\))?$/i.exec(output.trim());
  return m ? m[1]! : null;
}

const spec = {
  name: "Antigravity",
  command: "agy",
  candidates: antigravityCandidates,
  parseVersion: parseAntigravityVersion,
  update: "Run `agy update`",
};

export function checkAntigravityCli(deps: CheckDeps) {
  return checkBinary(spec, deps);
}

/** The app's Antigravity CLI: cached last status and deduplicated checks. */
export class AntigravityCli extends CliBinary {
  protected readonly minVersion: string;

  constructor(deps: AntigravityCliDeps) {
    super(spec, deps);
    this.minVersion = deps.minVersion;
  }
}
