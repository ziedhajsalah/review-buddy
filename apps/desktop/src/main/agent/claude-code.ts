/**
 * The Claude Code the reviews run (US-21): the user's own installed `claude`,
 * not a copy in the app. Main looks for it in the PATH and in the usual
 * install folders (an app started from the Dock or the Start menu does not
 * get the shell's PATH), or uses the one the user chose in Settings. It must
 * be at least the Claude Code version of the Agent SDK the app is built with;
 * newer versions are accepted (Claude Code updates itself often).
 *
 * No Electron imports: tested with bun and fake `claude` scripts.
 */
import { posix } from "node:path";
import {
  type CheckDeps,
  CliBinary,
  type CliDeps,
  checkBinary,
  cliCandidates,
} from "./cli-binary.ts";

export type ClaudeCodeDeps = CliDeps & { minVersion: string };
export { compareVersions } from "./cli-binary.ts";

export function claudeCandidates(
  platform: string,
  env: Record<string, string | undefined>,
  home: string,
): string[] {
  return cliCandidates("claude", platform, env, home, [posix.join(home, ".claude", "local")]);
}

/** "2.1.311 (Claude Code)" → "2.1.311"; null for anything else. */
export function parseClaudeVersion(output: string): string | null {
  const m = /^(\d+\.\d+\.\d+)\s+\(Claude Code\)/.exec(output.trim());
  return m ? m[1]! : null;
}

const spec = {
  name: "Claude Code",
  command: "claude",
  candidates: claudeCandidates,
  parseVersion: parseClaudeVersion,
  update: "Run `claude update`",
};

export function checkClaudeCode(deps: CheckDeps) {
  return checkBinary(spec, deps);
}

export class ClaudeCode extends CliBinary {
  constructor(deps: ClaudeCodeDeps) {
    super(spec, deps);
  }
}
