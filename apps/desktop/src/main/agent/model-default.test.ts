import { expect, test } from "bun:test";
import { createModelDefault } from "./model-default.ts";

function setup(kept: unknown) {
  const writes: unknown[] = [];
  const choice = createModelDefault(
    { read: async () => kept, update: async (c) => void writes.push(c) },
    { known: () => [{ value: "small", displayName: "Small", supportedEffortLevels: ["low"] }] },
  );
  return { choice, writes };
}

test("a hand-edited settings file is checked when it is read", async () => {
  const { choice } = setup({ model: "opus; rm -rf /", effort: "high", claudePath: "/x" });
  expect(await choice.get()).toEqual({ effort: "high" });
});

test("what the renderer sends is checked, and kept inside what the model offers", async () => {
  const { choice, writes } = setup({});
  expect(await choice.set({ model: "small", effort: "max" })).toEqual({
    model: "small",
    effort: "low",
  });
  expect(await choice.set("nonsense")).toEqual({});
  expect(writes).toEqual([
    { model: "small", effort: "low" },
    { model: undefined, effort: undefined }, // back to Claude Code's default
  ]);
});
