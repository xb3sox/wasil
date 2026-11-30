import { fileURLToPath } from "node:url";
import { mergeConfig } from "vitest/config";

import baseConfig from "@workspace/vitest-config/base";

export default mergeConfig(baseConfig, {
  // tsconfig keeps JSX as-is for Next; tests compile it themselves.
  oxc: { jsx: { runtime: "automatic" } },
  resolve: {
    alias: { "~": fileURLToPath(new URL("src", import.meta.url)) },
  },
});
