/**
 * Lint passing only says that nothing breaks the rules today. These tests say
 * that the rules still bite: each one lints code that must be refused, as if
 * it were saved at `file`, next to a legal twin where the difference matters.
 */
import { expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { ESLint } from "eslint";
import { MODULES } from "./modules.ts";
import { architectureConfig } from "./rules.ts";

const root = join(import.meta.dir, "..");
const eslint = new ESLint({
  cwd: root,
  overrideConfigFile: true,
  baseConfig: architectureConfig(MODULES),
});

/** The rules `code` breaks at `file`. */
async function broken(file: string, code: string): Promise<string[]> {
  const results = await eslint.lintText(code, { filePath: join(root, file) });
  // No result means ESLint skipped the file: that must not read as "clean".
  expect(results).toHaveLength(1);
  return results[0]!.messages.map((m) => m.ruleId ?? `fatal: ${m.message}`);
}

const DEPENDENCIES = "boundaries/dependencies";
const SYNTAX = "no-restricted-syntax";
const MAIN = "apps/desktop/src/main";
const RENDERER = "apps/desktop/src/renderer/src";

const REFUSED: [what: string, file: string, code: string, rule: string][] = [
  // Between modules.
  [
    "a renderer feature imports another feature",
    `${RENDERER}/features/pulls/x.ts`,
    `import { RepoList } from "../repos/index.ts"; RepoList;`,
    DEPENDENCIES,
  ],
  [
    "the renderer imports main",
    `${RENDERER}/app/x.ts`,
    `import { GitHubAuth } from "../../../main/github/index.ts"; GitHubAuth;`,
    DEPENDENCIES,
  ],
  [
    "a type-only import counts too",
    `${MAIN}/github/x.ts`,
    `import type { ReviewStore } from "../reviews/index.ts"; export type X = ReviewStore;`,
    DEPENDENCIES,
  ],
  [
    "a re-export counts too",
    `${MAIN}/github/x.ts`,
    `export { ReviewStore } from "../reviews/index.ts";`,
    DEPENDENCIES,
  ],
  [
    "an import past a module's entry file",
    `${MAIN}/reviews/x.ts`,
    `import { SHA } from "../github/pr-ref.ts"; SHA;`,
    DEPENDENCIES,
  ],
  [
    "core's pure part imports its Node part",
    "packages/core/src/x.ts",
    `import { repoToplevel } from "./node/git.ts"; repoToplevel;`,
    DEPENDENCIES,
  ],
  [
    "the viewer imports core's Node part, by package name",
    "packages/viewer/src/lib/x.ts",
    `import { repoToplevel } from "@review-buddy/core/node/git"; repoToplevel;`,
    DEPENDENCIES,
  ],
  [
    "a core file that is not exported",
    "apps/plugin/src/server/x.ts",
    `import { isNoiseFile } from "@review-buddy/core/noise"; isNoiseFile;`,
    DEPENDENCIES,
  ],
  [
    "a relative path into another package",
    "apps/plugin/ui/src/x.ts",
    `import { cn } from "../../../../packages/viewer/src/lib/utils.ts"; cn;`,
    DEPENDENCIES,
  ],
  [
    "the viewer's lib imports a hook",
    "packages/viewer/src/lib/x.ts",
    `import { useFileFocus } from "../hooks/useFileFocus.ts"; useFileFocus;`,
    DEPENDENCIES,
  ],
  // Packages and Node built-ins.
  [
    "React in the viewer's lib",
    "packages/viewer/src/lib/x.ts",
    `import { useState } from "react"; useState;`,
    DEPENDENCIES,
  ],
  [
    "Electron outside main's shell",
    `${MAIN}/github/x.ts`,
    `import { net } from "electron"; net;`,
    DEPENDENCIES,
  ],
  [
    "a Node built-in in core",
    "packages/core/src/x.ts",
    `import { join } from "node:path"; join;`,
    DEPENDENCIES,
  ],
  [
    "production code imports test code",
    "packages/core/src/node/x.ts",
    `import { makeTempRepo } from "./test-repo.ts"; makeTempRepo;`,
    DEPENDENCIES,
  ],
  [
    "the test runner in production code",
    "packages/core/src/x.ts",
    `import { mock } from "bun:test"; mock;`,
    DEPENDENCIES,
  ],
  // A file outside every module.
  [
    "a file in no module",
    "apps/new-app/src/x.ts",
    "export const x = 1;",
    "boundaries/no-unknown-files",
  ],
  // Capabilities.
  [
    "the environment, outside the plugin's config",
    "apps/plugin/src/server/x.ts",
    "export const x = process.env.HOME;",
    SYNTAX,
  ],
  ["Bun in core", "packages/core/src/x.ts", "export const x = Bun.version;", SYNTAX],
  ["fetch in the viewer", "packages/viewer/src/components/x.tsx", `void fetch("/api");`, SYNTAX],
  [
    "window.fetch too",
    "packages/viewer/src/components/x.tsx",
    `void window.fetch("/api");`,
    SYNTAX,
  ],
  [
    "localStorage in a component",
    "packages/viewer/src/components/x.tsx",
    "localStorage.clear();",
    SYNTAX,
  ],
  [
    "the bridge taken from window",
    `${RENDERER}/features/repos/x.ts`,
    "export const x = window.reviewBuddy;",
    SYNTAX,
  ],
  [
    "an IPC handler outside main/ipc",
    `${MAIN}/app/x.ts`,
    `import { ipcMain } from "electron"; ipcMain;`,
    SYNTAX,
  ],
  [
    "a late import outside main/app",
    `${MAIN}/agent/x.ts`,
    `export const x = () => import("./runner.ts");`,
    SYNTAX,
  ],
  [
    "the Agent SDK pulled into the start of the app",
    `${MAIN}/agent/index.ts`,
    `export { runReview } from "./runner.ts";`,
    SYNTAX,
  ],
  // Exports.
  ["export *", "packages/core/src/x.ts", `export * from "./types.ts";`, SYNTAX],
  ["a default export", "packages/core/src/x.ts", "export default 1;", SYNTAX],
  ["exported mutable state", "packages/core/src/x.ts", "export let x = 1;", SYNTAX],
  // Size.
  ["a file that is too long", "packages/core/src/x.ts", "void 0;\n".repeat(400), "max-lines"],
  // The rules cannot be switched off from inside a file.
  [
    "an eslint-disable comment",
    "packages/core/src/x.ts",
    "/* eslint-disable */\nexport default 1;",
    SYNTAX,
  ],
];

for (const [what, file, code, rule] of REFUSED) {
  test(`refused: ${what}`, async () => {
    expect(await broken(file, code)).toContain(rule);
  });
}

const ALLOWED: [what: string, file: string, code: string][] = [
  [
    "a module through its entry file",
    `${MAIN}/reviews/x.ts`,
    `import { parseLabel } from "../github/index.ts"; parseLabel;`,
  ],
  [
    "a workspace package through its exports",
    "apps/plugin/src/server/x.ts",
    `import { languageOf } from "@review-buddy/core/diff"; languageOf;`,
  ],
  [
    "the environment in the plugin's config",
    "apps/plugin/src/runtime/x.ts",
    "export const x = process.env.HOME;",
  ],
  [
    "test helpers in a test",
    "packages/core/src/node/x.test.ts",
    `import { expect } from "bun:test"; import { makeTempRepo } from "./test-repo.ts"; expect(makeTempRepo);`,
  ],
  [
    "the fixture review in a feature's test",
    `${RENDERER}/features/pulls/x.test.ts`,
    `import { loadFixtureReview } from "../../../../fixture/index.ts"; loadFixtureReview;`,
  ],
];

for (const [what, file, code] of ALLOWED) {
  test(`allowed: ${what}`, async () => {
    expect(await broken(file, code)).toEqual([]);
  });
}

test("a test may not reach into another module either", async () => {
  const code = `import { RepoList } from "../repos/index.ts"; RepoList;`;
  expect(await broken(`${RENDERER}/features/pulls/x.test.ts`, code)).toContain(DEPENDENCIES);
});

test("the table names real folders and files, once each", () => {
  expect(new Set(MODULES.map((m) => m.name)).size).toBe(MODULES.length);
  expect(new Set(MODULES.map((m) => m.path)).size).toBe(MODULES.length);
  for (const m of MODULES) {
    for (const entry of m.entry ?? ["index.ts"]) {
      if (!entry.includes("*")) expect(existsSync(join(root, m.path, entry))).toBe(true);
    }
    expect(existsSync(join(root, m.path))).toBe(true);
  }
});

test("modules do not depend on each other in a circle", () => {
  const uses = new Map(MODULES.map((m) => [m.name, m.uses ?? []]));
  const done = new Set<string>();
  const visit = (name: string, path: string[]): void => {
    if (path.includes(name)) throw new Error(`circle: ${[...path, name].join(" → ")}`);
    if (done.has(name)) return;
    for (const next of uses.get(name) ?? []) visit(next, [...path, name]);
    done.add(name);
  };
  for (const name of uses.keys()) visit(name, []);
});

test("a module's packages are declared in its own package.json", () => {
  for (const m of MODULES) {
    let dir = join(root, m.path);
    while (!existsSync(join(dir, "package.json"))) dir = dirname(dir);
    const json = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
    const declared = {
      ...json.dependencies,
      ...json.devDependencies,
      ...json.peerDependencies,
    };
    for (const name of m.packages ?? [])
      expect({ [m.name]: declared }).toHaveProperty([m.name, name]);
  }
});

test("core exports files by name, and only existing ones", () => {
  const dir = join(root, "packages/core");
  const { exports } = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
  for (const [name, file] of Object.entries<string>(exports)) {
    expect(name).not.toContain("*");
    expect(existsSync(join(dir, file))).toBe(true);
  }
});
