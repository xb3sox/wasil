import { workflow } from "@workflow/vitest";
import { defineConfig } from "vitest/config";

/** Workflow DevKit suite: needs the SWC transform + bundle build from the plugin. */
export default defineConfig({
  plugins: [workflow()],
  test: {
    include: ["src/wdk.integration.test.ts"],
    testTimeout: 60_000,
    hookTimeout: 60_000,
    fileParallelism: false,
  },
});
