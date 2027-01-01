/**
 * The modules of this repository, and what each one may use. This table is the
 * architecture: `rules.ts` turns it into ESLint rules (`pnpm lint:architecture`)
 * and `architecture.test.ts` checks that they hold and that they bite.
 *
 * To add a module: add a row. A source file in no module is a lint error. To
 * use another module or package: add it to the row, where a reviewer sees it.
 */

/** Things only some modules may touch, whatever they import. */
export type Capability =
  /** `process.env`. */
  | "env"
  /** The `Bun` global (core and the desktop app also run on Node). */
  | "bun"
  /** `fetch` and friends: a page gets its data from the API it is given. */
  | "network"
  /** localStorage, sessionStorage, document.cookie. */
  | "browser-storage"
  /** `import()`: loading code late is a decision of the module that starts things. */
  | "dynamic-import"
  /** `window.reviewBuddy`: the bridge is passed down as a prop. */
  | "bridge-global"
  /** Electron's `ipcMain`: every channel is registered (and its caller checked) in one module. */
  | "ipc-main"
  /** Electron's `ipcRenderer`. */
  | "ipc-renderer";

export interface Module {
  name: string;
  /** Folder, from the repository root. The deepest module that holds a file owns it. */
  path: string;
  /** Files other modules may import, from `path`. Default: `index.ts` only. */
  entry?: string[];
  /** Modules this one may import. */
  uses?: string[];
  /** npm packages this one may import. */
  packages?: string[];
  /** Imports only a bundler can resolve (`?raw`), as written. */
  assets?: string[];
  /** May import Node built-ins. */
  node?: boolean;
  can?: Capability[];
}

const CORE = "packages/core";
const VIEWER = "packages/viewer";
const PLUGIN = "apps/plugin";
const DESKTOP = "apps/desktop";
const RENDERER = `${DESKTOP}/src/renderer/src`;

/** What a feature of the desktop renderer may use: never another feature. */
const feature = (name: string, more: Partial<Module> = {}): Module => ({
  name: `renderer-${name}`,
  path: `${RENDERER}/features/${name}`,
  uses: ["desktop-ipc-contract", "renderer-lib", "viewer"],
  packages: ["react"],
  ...more,
});

const FEATURES = [
  feature("repos"),
  feature("pulls", {
    uses: [
      "desktop-ipc-contract",
      "desktop-models",
      "renderer-lib",
      "renderer-model-choice",
      "viewer",
    ],
  }),
  feature("review-run", {
    uses: ["desktop-ipc-contract", "desktop-models", "renderer-lib", "viewer"],
  }),
  feature("post-review", { uses: ["core", "desktop-ipc-contract", "renderer-lib", "viewer"] }),
  feature("settings", {
    uses: ["desktop-ipc-contract", "renderer-lib", "renderer-model-choice", "viewer"],
  }),
];

export const MODULES: Module[] = [
  // ── packages/core: no runtime APIs at all; core/node adds Node.
  { name: "core", path: `${CORE}/src`, entry: ["*.ts"], packages: ["zod"] },
  { name: "core-node", path: `${CORE}/src/node`, entry: ["*.ts"], uses: ["core"], node: true },
  { name: "core-assets", path: `${CORE}/schemas`, entry: ["*.json"] },

  // ── packages/viewer: lib ← hooks ← components ← the viewer itself.
  {
    name: "viewer",
    path: `${VIEWER}/src`,
    entry: ["index.ts", "ui.ts", "theme.css"],
    uses: ["core", "viewer-api", "viewer-lib", "viewer-hooks", "viewer-ui", "viewer-components"],
    packages: ["react", "@pierre/diffs"],
  },
  {
    name: "viewer-components",
    path: `${VIEWER}/src/components`,
    entry: ["*.tsx"],
    uses: ["core", "viewer-api", "viewer-lib", "viewer-hooks", "viewer-ui"],
    packages: ["react", "@pierre/diffs", "radix-ui", "react-markdown", "remark-gfm"],
  },
  {
    name: "viewer-ui",
    path: `${VIEWER}/src/components/ui`,
    entry: ["*.tsx"],
    uses: ["viewer-lib"],
    packages: ["react", "radix-ui", "class-variance-authority"],
  },
  {
    name: "viewer-hooks",
    path: `${VIEWER}/src/hooks`,
    entry: ["*.ts"],
    uses: ["core", "viewer-api", "viewer-lib"],
    packages: ["react", "@pierre/diffs"],
    can: ["browser-storage"],
  },
  {
    name: "viewer-api",
    path: `${VIEWER}/src/api`,
    entry: ["*.tsx"],
    uses: ["core"],
    packages: ["react"],
  },
  {
    name: "viewer-lib",
    path: `${VIEWER}/src/lib`,
    entry: ["*.ts"],
    uses: ["core"],
    packages: ["@pierre/diffs", "clsx", "shiki", "tailwind-merge", "zod"],
  },
  {
    name: "viewer-fixtures",
    path: `${VIEWER}/src/stories`,
    entry: ["fixtures.ts"],
    uses: ["core", "viewer-api", "viewer-lib"],
  },
  {
    name: "viewer-test-helpers",
    path: `${VIEWER}/test`,
    entry: ["*.tsx"],
    uses: ["viewer-api"],
    packages: ["react", "@pierre/diffs", "@happy-dom/global-registrator"],
  },

  // ── apps/plugin: runtime ← server ← cli, mcp.
  {
    name: "plugin-runtime",
    path: `${PLUGIN}/src/runtime`,
    node: true,
    can: ["env"],
  },
  {
    name: "plugin-server",
    path: `${PLUGIN}/src/server`,
    uses: ["core", "core-node", "plugin-runtime"],
    node: true,
    can: ["bun"],
  },
  {
    name: "plugin-cli",
    path: `${PLUGIN}/src/cli`,
    entry: [],
    uses: ["core", "plugin-runtime", "plugin-server"],
    node: true,
    can: ["bun"],
  },
  {
    name: "plugin-mcp",
    path: `${PLUGIN}/src/mcp`,
    entry: [],
    uses: ["core", "core-node", "core-assets", "plugin-runtime", "plugin-server"],
    packages: ["@modelcontextprotocol/sdk"],
    node: true,
  },
  // Only test files live here: test-helpers.ts and prompts.test.ts.
  {
    name: "plugin-test-helpers",
    path: `${PLUGIN}/src`,
    entry: ["test-helpers.ts"],
    uses: ["core"],
  },
  {
    name: "plugin-ui",
    path: `${PLUGIN}/ui/src`,
    entry: [],
    uses: ["core", "viewer"],
    packages: ["react-dom"],
    can: ["network", "browser-storage"],
  },

  // ── apps/desktop, shared by main, preload and renderer: types and channel names.
  { name: "desktop-ipc-contract", path: `${DESKTOP}/src/shared/ipc`, uses: ["core"] },
  { name: "desktop-models", path: `${DESKTOP}/src/shared/models`, uses: ["desktop-ipc-contract"] },
  {
    name: "desktop-fixture",
    path: `${DESKTOP}/src/fixture`,
    entry: ["index.ts", "review.json"],
    uses: ["core"],
  },
  {
    name: "desktop-preload",
    path: `${DESKTOP}/src/preload`,
    entry: [],
    uses: ["desktop-ipc-contract"],
    packages: ["electron"],
    can: ["ipc-renderer"],
  },

  // ── apps/desktop main: github ← reviews ← agent ← ipc ← app ← the entry.
  // Only ipc, app and the entry know Electron, so the rest is tested with Bun.
  {
    name: "main",
    path: `${DESKTOP}/src/main`,
    entry: [],
    uses: ["desktop-ipc-contract", "desktop-fixture", "main-app", "main-ipc"],
    packages: ["electron"],
  },
  {
    name: "main-app",
    path: `${DESKTOP}/src/main/app`,
    uses: [
      "desktop-ipc-contract",
      "desktop-models",
      "main-agent",
      "main-github",
      "main-reviews",
      "main-security",
      "main-settings",
    ],
    packages: ["electron", "@anthropic-ai/claude-agent-sdk"],
    assets: ["@review-buddy/core/prompts/review-desktop.md?raw", "../../../build/icon.png?asset"],
    node: true,
    can: ["env", "dynamic-import"],
  },
  {
    name: "main-ipc",
    path: `${DESKTOP}/src/main/ipc`,
    uses: ["desktop-ipc-contract", "main-agent", "main-github", "main-reviews"],
    packages: ["electron"],
    can: ["ipc-main"],
  },
  {
    name: "main-agent",
    path: `${DESKTOP}/src/main/agent`,
    // runner.ts loads the Agent SDK, so it is its own entry, imported late.
    entry: ["index.ts", "runner.ts", "sdk-version.ts"],
    uses: [
      "core",
      "core-assets",
      "desktop-ipc-contract",
      "desktop-models",
      "main-github",
      "main-reviews",
    ],
    packages: ["@anthropic-ai/claude-agent-sdk", "@modelcontextprotocol/sdk", "zod"],
    node: true,
    can: ["env"],
  },
  {
    name: "main-reviews",
    path: `${DESKTOP}/src/main/reviews`,
    uses: ["core", "desktop-ipc-contract", "desktop-models", "main-github"],
    node: true,
  },
  {
    name: "main-github",
    path: `${DESKTOP}/src/main/github`,
    uses: ["core", "desktop-ipc-contract"],
    node: true,
    can: ["env"],
  },
  { name: "main-security", path: `${DESKTOP}/src/main/security`, uses: ["core"] },
  {
    name: "main-settings",
    path: `${DESKTOP}/src/main/settings`,
    uses: ["desktop-ipc-contract"],
    node: true,
  },

  // ── apps/desktop renderer: lib ← features (never each other) ← app ← the entry.
  {
    name: "renderer",
    path: RENDERER,
    entry: [],
    uses: ["desktop-ipc-contract", "renderer-app", "viewer"],
    packages: ["react-dom"],
    can: ["bridge-global"],
  },
  {
    name: "renderer-app",
    path: `${RENDERER}/app`,
    entry: ["App.tsx"],
    uses: [
      "desktop-ipc-contract",
      "renderer-lib",
      "renderer-model-choice",
      "viewer",
      ...FEATURES.map((f) => f.name),
    ],
    packages: ["react"],
  },
  ...FEATURES,
  {
    // The model pickers, which two features and the app shell show.
    name: "renderer-model-choice",
    path: `${RENDERER}/model-choice`,
    uses: ["desktop-ipc-contract", "desktop-models", "viewer"],
    packages: ["react"],
  },
  {
    name: "renderer-lib",
    path: `${RENDERER}/lib`,
    entry: ["*.ts"],
    uses: ["desktop-ipc-contract"],
    packages: ["react"],
  },
];

/** Modules any test or story may use, on top of what its own module may. */
export const TEST_ONLY_MODULES = [
  "viewer-fixtures",
  "viewer-test-helpers",
  "desktop-fixture",
  "plugin-test-helpers",
  "core-node",
];

/** Packages any test or story may import. */
export const TEST_ONLY_PACKAGES = ["bun:test", "@testing-library/react", "@storybook/react-vite"];

/** Tests, stories and their helpers. Production code never imports them. */
export const TEST_FILES = [
  "**/*.test.{ts,tsx}",
  "**/*.stories.tsx",
  "**/src/stories/**",
  `${VIEWER}/test/**`,
  "**/src/node/test-repo.ts",
  `${PLUGIN}/src/test-helpers.ts`,
  `${DESKTOP}/src/main/agent/mcp-test-client.ts`,
];

/** No module file is longer than this (blank lines and comments not counted). */
export const MAX_LINES = 320;
