import * as diffsReact from "@pierre/diffs/react";

/**
 * `@pierre/diffs/react` without the real diff rendering. Bun keeps a module
 * mock for the whole run, so every other export stays the real one: a mock in
 * one test file must not take them away from the next file.
 */
export const diffsReactStub = {
  ...diffsReact,
  PatchDiff: () => <div data-testid="patch-diff" />,
  FileDiff: () => null,
};
