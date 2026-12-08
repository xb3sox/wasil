import { defineConfig } from "vitest/config";

/** DBOS suite: plain Vitest, no build step or plugin. */
export default defineConfig({
  test: {
    include: ["src/dbos.test.ts"],
    testTimeout: 60_000,
    hookTimeout: 60_000,
    fileParallelism: false,
  },
});
