import { defineConfig, mergeConfig } from "vitest/config";

import baseConfig from "@workspace/vitest-config/base";

export default mergeConfig(
  baseConfig,
  defineConfig({
    test: {
      coverage: {
        // Floor below the measured level (~88% lines, ~75% branches) so a
        // drop fails `pnpm test` (and so CI) without flaking on small changes.
        thresholds: {
          lines: 80,
          statements: 80,
          functions: 80,
          branches: 70,
        },
      },
    },
    oxc: {
      jsx: {
        runtime: "automatic",
      },
    },
  }),
);
