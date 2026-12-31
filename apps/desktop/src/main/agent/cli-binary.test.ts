import { expect, test } from "bun:test";
import { checkBinary, cliCandidates } from "./cli-binary.ts";

const spec = {
  name: "Example CLI",
  command: "example",
  candidates: (platform: string, env: Record<string, string | undefined>, home: string) =>
    cliCandidates("example", platform, env, home),
  parseVersion: (output: string) => output,
  update: "Update Example CLI",
};

test("a CLI may have no minimum version", async () => {
  const status = await checkBinary(spec, {
    platform: "linux",
    env: { PATH: ".:/bin" },
    home: "/home/me",
    exists: () => true,
    run: async () => ({ stdout: "1.0.0" }),
  });
  expect(status).toMatchObject({ state: "ok", path: "/bin/example", version: "1.0.0" });
  expect(status.minVersion).toBeUndefined();
});

test("Windows rejects relative paths and shell shims before execution", async () => {
  for (const chosen of ["example.exe", "C:\\bin\\example.cmd", "C:\\bin\\example.bat"]) {
    const status = await checkBinary(spec, {
      platform: "win32",
      chosen,
      exists: () => true,
      run: async () => {
        throw new Error("unexpected launch");
      },
    });
    expect(status.state).toBe("broken");
  }
});
