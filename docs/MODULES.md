# Modules

The code is split into modules, and the lint fails when one reaches into
another in a way that is not allowed. The rules live in `architecture/`:

| File | What it holds |
|---|---|
| `architecture/modules.ts` | The table: every module, what it may import, which packages it may use, what else it can do |
| `architecture/rules.ts` | Turns the table into ESLint rules |
| `architecture/architecture.test.ts` | Lints code that must be refused, so a rule that stops working fails a test |

`pnpm lint` runs Biome (style, bugs, import cycles) and then ESLint
(architecture only). `pnpm lint:architecture` runs ESLint alone and
`pnpm test:architecture` runs the tests. All of it is part of `pnpm verify` and CI.

## The rules

1. **Every source file belongs to a module.** A new top-level folder needs a
   row in the table.
2. **A module may import only what its row lists**: other modules (`uses`), npm
   packages (`packages`), Node built-ins (`node`). Everything else is refused,
   type-only imports and re-exports included.
3. **Other modules import a module through its entry file**, `index.ts` unless
   the row says otherwise. Other packages go through the `exports` of
   `package.json`; core lists each file it exports.
4. **What needs no import is a capability** (`can`): reading the environment,
   Bun APIs, network, browser storage, `import()`, the `window.reviewBuddy`
   bridge, `ipcMain`, `ipcRenderer`. Only the modules that own one have it.
5. **Exports are named**: no `export *`, no default exports, no exported `let`.
6. **No import cycles**, and no cycles in the table.
7. **A file has at most 320 lines of code.** Tests are exempt.
8. **Production code does not import test code.** Tests get the test packages
   and shared fixtures, but the module rules still apply to them.

`eslint-disable` comments have no effect. An exception is a change to the
table, where a reviewer sees it.

## Who may use whom

```
core ← core/node
core ← viewer (lib ← hooks ← components)     never fetches; gets a ReviewApi
core, core/node ← plugin (runtime ← server ← cli, mcp)

desktop: shared/ipc (the contract) ← shared/models ← main, renderer; preload uses shared/ipc
  main:      index → app, ipc → agent, github, reviews (app also: settings, security)
  renderer:  main.tsx → app → features/* → model-choice, lib
```

This is the shape; the table is exact. Features never import each other: what
two of them need goes to `lib` or a module of its own (`model-choice`), and `app` puts them together.

## Adding a module

1. Make the folder, with an `index.ts` that names what others may use.
2. Add a row to `architecture/modules.ts`. Start with no permissions, run
   `pnpm lint:architecture`, and add only what you can justify.
3. Add its name to the `uses` of the modules that need it.
