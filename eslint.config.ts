import { defineConfig, globalIgnores } from "eslint/config";
import { MODULES } from "./architecture/modules.ts";
import { architectureConfig } from "./architecture/rules.ts";

// Architecture only: Biome does all other linting (see architecture/rules.ts).
export default defineConfig([
  globalIgnores(["**/node_modules", "**/dist", "**/out", "**/release", "**/storybook-static"]),
  ...architectureConfig(MODULES),
]);
