import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// ISSUE-031 — regression suite runner. Server-logic-first (node env, no jsdom):
// unit tests are pure; integration tests invoke route handlers as direct
// function calls against a throwaway SQLite DB (tests/setup/global-setup.ts).
const rootDir = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      // Mirror tsconfig paths (@/* -> ./src/*).
      "@": path.resolve(rootDir, "src"),
      // Test-only neutralizations — production modules keep them; the suite
      // never exercises the real RSC runtime or the AI SDK (see ISSUE-031
      // constraints: deterministic, no network, no AI calls).
      "server-only": path.resolve(rootDir, "tests/stubs/empty.ts"),
      "z-ai-web-dev-sdk": path.resolve(rootDir, "tests/stubs/zai.ts"),
    },
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    // SQLite cannot safely take parallel writers from separate processes —
    // run every test file sequentially in one forked worker.
    pool: "forks",
    poolOptions: { forks: { singleFork: true } },
    testTimeout: 20_000,
    // env.ts must run BEFORE any app import so DATABASE_URL/config resolve to
    // the throwaway test DB; next-context.ts shims next/headers + after().
    setupFiles: ["tests/setup/env.ts", "tests/setup/next-context.ts"],
    globalSetup: ["tests/setup/global-setup.ts"],
  },
});
