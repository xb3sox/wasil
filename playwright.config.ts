import { defineConfig } from "playwright/test";

/**
 * ISSUE-135 / MS-16 — browser E2E journey harness (local leg).
 *
 * Laws this config obeys:
 *  - D18b (no local `next build`): the suite runs against the LIVE dev server
 *    (watchdog-managed on :3000 in this sandbox). `webServer` reuses any
 *    already-healthy server; only when none answers does it boot `bun run
 *    dev` — never a build. `E2E_BASE_URL` lets CI point the same specs at a
 *    built server later (CI execution itself is blocked: BLK-4 billing).
 *  - D18 (memory law): workers=1 (one Chromium, serial journeys), no trace /
 *    screenshot / video artifacts. Never run concurrently with
 *    scripts/load-validate.sh.
 *  - Runner = the pinned `playwright` package (1.65.1, provisioned by
 *    ISSUE-023/128 a11y scanners) — `playwright/test` bundles the runner; no
 *    new dependency (D46).
 *
 * vitest owns the `*.test.ts` files under tests/ only — the `*.spec.ts`
 * files under tests/e2e are invisible to the unit suite (no runner clash).
 */
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 60000,
  expect: { timeout: 10000 },
  // Serial, single-process: keeps tooling RSS bounded (one Chromium) and
  // avoids SQLite write contention on the shared demo DB.
  workers: 1,
  fullyParallel: false,
  retries: 0,
  reporter: [["line"]],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3000",
    headless: true,
    // Journeys are selector-driven; SSE on the chat surface keeps the
    // network busy, so default to a relaxed load state per action.
    navigationTimeout: 45000,
    actionTimeout: 15000,
    trace: "off",
    screenshot: "off",
    video: "off",
  },
  webServer: process.env.E2E_NO_WEBSERVER
    ? undefined
    : {
        // Reuse-first: a healthy server (sandbox watchdog) skips boot
        // entirely. The command is the fallback only — `bun run dev` boots
        // the dev server, never a build (D18b).
        command: "bun run dev",
        url: "http://localhost:3000/api/health",
        reuseExistingServer: true,
        timeout: 120000,
      },
});
