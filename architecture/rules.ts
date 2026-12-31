/**
 * Turns the module table into ESLint rules. Biome does all other linting and
 * the formatting; ESLint is here for what Biome cannot say:
 *
 *  - `boundaries/dependencies`: who may import whom, only through entry files,
 *    and which npm packages and Node built-ins a module may use;
 *  - `boundaries/no-unknown-files`: every source file belongs to a module;
 *  - `no-restricted-syntax`: capabilities (env, network, …) that need no
 *    import, and exports that would hide a module's public API;
 *  - `max-lines`: a file that grew into two modules.
 *
 * Import cycles are Biome's (`noImportCycles` in biome.jsonc).
 */
import * as parser from "@typescript-eslint/parser";
import type { Linter } from "eslint";
import boundaries from "eslint-plugin-boundaries";
import {
  type Capability,
  MAX_LINES,
  type Module,
  TEST_FILES,
  TEST_ONLY_MODULES,
  TEST_ONLY_PACKAGES,
} from "./modules.ts";

interface Restriction {
  selector: string;
  message: string;
}

const global = (name: string) =>
  `:matches(MemberExpression[object.name='${name}'], MemberExpression[object.name='globalThis'][property.name='${name}'], MemberExpression[object.name='window'][property.name='${name}'])`;
const call = (name: string) =>
  `:matches(CallExpression, NewExpression):matches([callee.name='${name}'], [callee.object.name=/^(window|globalThis)$/][callee.property.name='${name}'])`;
const imported = (from: string, name: string) =>
  `ImportDeclaration[source.value='${from}'] ImportSpecifier[imported.name='${name}']`;

/** What a module without the capability may not write. */
const WITHOUT: Record<Capability, Restriction[]> = {
  env: [
    {
      selector: "MemberExpression[object.name='process'][property.name='env']",
      message:
        "This module may not read the environment: take the value as an argument, or read it in the module that starts things.",
    },
  ],
  bun: [
    {
      selector: global("Bun"),
      message: "This module may not use Bun's APIs: it also runs on Node or in a browser.",
    },
  ],
  network: ["fetch", "XMLHttpRequest", "WebSocket", "EventSource"].map((name) => ({
    selector: call(name),
    message: "This module may not use the network by itself: use the API or fetch it is given.",
  })),
  "browser-storage": [
    ...["localStorage", "sessionStorage"].map((name) => ({
      selector: global(name),
      message:
        "This module may not keep state in the browser: in the viewer, use usePersistedState.",
    })),
    {
      selector: "MemberExpression[object.name='document'][property.name='cookie']",
      message:
        "This module may not keep state in the browser: in the viewer, use usePersistedState.",
    },
  ],
  "dynamic-import": [
    {
      selector: "ImportExpression",
      message: "Import statically: only the module that starts things decides what loads late.",
    },
  ],
  "bridge-global": [
    {
      selector: "MemberExpression[property.name='reviewBuddy']",
      message: "Take the bridge (or the part you use) as a prop, not from window.",
    },
  ],
  "ipc-main": [
    {
      selector: imported("electron", "ipcMain"),
      message: "Register IPC handlers in main/ipc: it checks which page is calling.",
    },
  ],
  "ipc-renderer": [
    {
      selector: imported("electron", "ipcRenderer"),
      message: "Only the preload script talks to ipcRenderer.",
    },
  ],
};

/** For every module: its public API is what its entry files say, by name. */
const EXPORTS: Restriction[] = [
  {
    selector: "ExportAllDeclaration",
    message: "Name what you export: `export *` makes everything public by accident.",
  },
  {
    selector: "ExportNamedDeclaration > VariableDeclaration[kind='let']",
    message: "Do not export mutable state: export a function that returns or changes it.",
  },
];

const DEFAULT_EXPORT: Restriction = {
  selector: "ExportDefaultDeclaration",
  message: "Use a named export: it has one name everywhere.",
};

/** The Agent SDK is large; the app loads it on the first review only. */
const LAZY_AGENT_SDK: Restriction[] = [
  {
    selector:
      "ExportNamedDeclaration[exportKind!='type'][source.value=/^\\.\\/(runner|review-tools)\\.ts$/]",
    message: "runner.ts loads the Agent SDK: import it late, do not re-export it.",
  },
];

const element = (type: string | string[]) => ({ element: { type } });
const entryOf = (m: Module) => ({
  element: { type: m.name, fileInternalPath: m.entry ?? ["index.ts"] },
});
/** An npm package, and its subpaths. */
const npm = (packages: string[]) => ({ module: { origin: "external", source: packages } });

export function restrictionsFor(module: Module, test: boolean): Restriction[] {
  if (test) return EXPORTS;
  const can = new Set(module.can);
  return [
    ...EXPORTS,
    DEFAULT_EXPORT,
    ...(module.name === "main-agent" ? LAZY_AGENT_SDK : []),
    ...(Object.keys(WITHOUT) as Capability[]).filter((c) => !can.has(c)).flatMap((c) => WITHOUT[c]),
  ];
}

export function dependencyPolicies(modules: Module[]) {
  const byName = new Map(modules.map((m) => [m.name, m]));
  const get = (name: string): Module => {
    const found = byName.get(name);
    if (!found) throw new Error(`architecture/modules.ts: no module "${name}"`);
    return found;
  };
  const test = { file: { categories: "test" } };
  return [
    ...modules.flatMap((m) => {
      const to = [
        element(m.name), // its own files
        ...(m.uses ?? [])
          .map(get)
          .filter((u) => u.entry?.length !== 0)
          .map(entryOf),
        ...(m.packages?.length ? [npm(m.packages)] : []),
        ...(m.node ? [{ module: { origin: "core" } }] : []),
      ];
      return [
        { from: element(m.name), allow: { to } },
        ...(m.assets ?? []).map((source) => ({
          from: element(m.name),
          allow: { dependency: { source: source.replace("?", "\\?") } },
        })),
      ];
    }),
    {
      disallow: { to: test },
      message: "Production code may not import test code ({{to.element.fileInternalPath}}).",
    },
    {
      from: test,
      allow: {
        to: [
          ...TEST_ONLY_MODULES.map(get).map(entryOf),
          npm(TEST_ONLY_PACKAGES),
          { module: { origin: "core" } },
        ],
      },
    },
    // A test may use the test helpers of its own module.
    ...modules.map((m) => ({
      from: { ...element(m.name), ...test },
      allow: { to: element(m.name) },
    })),
  ];
}

const DEPENDENCY_MESSAGE =
  "{{from.element.type}} may not import {{dependency.source}}. Import a module through its entry file; what each module may use is in architecture/modules.ts.";

/** The ESLint config for a module table. */
export function architectureConfig(modules: Module[]): Linter.Config[] {
  const deepestFirst = [...modules].sort((a, b) => b.path.length - a.path.length);
  const filesOf = (m: Module) => `${m.path}/**/*.{ts,tsx}`;
  return [
    {
      files: ["{apps,packages}/**/src/**/*.{ts,tsx}", "packages/viewer/test/**/*.{ts,tsx}"],
      languageOptions: {
        parser: parser as Linter.Parser,
        parserOptions: { ecmaFeatures: { jsx: true } },
      },
      // Biome's suppressions are its own; ESLint's have no place here.
      linterOptions: { noInlineConfig: true },
      plugins: { boundaries },
      settings: {
        "import/resolver": {
          typescript: {
            project: ["packages/*/tsconfig.json", "apps/*/tsconfig*.json"],
            noWarnOnMultipleProjects: true,
          },
        },
        "boundaries/legacy-warnings": false,
        "boundaries/elements": deepestFirst.map((m) => ({
          type: m.name,
          pattern: m.path,
          partialMatch: false,
        })),
        "boundaries/files": [{ pattern: TEST_FILES, category: "test" }],
      },
      rules: {
        "boundaries/no-unknown-files": "error",
        "boundaries/dependencies": [
          "error",
          {
            default: "disallow",
            checkAllOrigins: true,
            checkUnknownLocals: true,
            checkInternals: true, // or a module's own code could import its test helpers
            message: DEPENDENCY_MESSAGE,
            policies: dependencyPolicies(modules),
          },
        ],
        "max-lines": ["error", { max: MAX_LINES, skipBlankLines: true, skipComments: true }],
      },
    },
    // One module after another, the deepest last: ESLint keeps the last match.
    ...[...deepestFirst].reverse().map(
      (m): Linter.Config => ({
        files: [filesOf(m)],
        rules: { "no-restricted-syntax": ["error", ...restrictionsFor(m, false)] },
      }),
    ),
    // Ambient types describe other people's modules, default exports included.
    { files: ["**/*.d.ts"], rules: { "no-restricted-syntax": "off" } },
    {
      files: TEST_FILES,
      rules: {
        "no-restricted-syntax": ["error", ...restrictionsFor(modules[0]!, true)],
        "max-lines": "off",
      },
    },
  ];
}
