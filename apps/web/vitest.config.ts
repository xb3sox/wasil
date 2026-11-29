import { fileURLToPath } from "node:url";
import { mergeConfig } from "vitest/config";

import baseConfig from "@workspace/vitest-config/base";

export default mergeConfig(baseConfig, {
  resolve: {
    alias: { "~": fileURLToPath(new URL("src", import.meta.url)) },
  },
});
