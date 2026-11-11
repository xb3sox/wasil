import { spawnSync } from "node:child_process";
import { rmSync } from "node:fs";
import { TEST_DB_FILE, TEST_DB_URL } from "./db-url";

/**
 * Vitest globalSetup: guarantees a fresh, schema-complete SQLite file per
 * run — real Prisma, no mocks (ISSUE-031 requirement 3).
 */
export async function setup(): Promise<void> {
  rmSync(TEST_DB_FILE, { force: true });
  rmSync(`${TEST_DB_FILE}-journal`, { force: true });
  // R3 (PF-3): WAL/-shm sidecars outlive the main file and violate this
  // file's own "ls db/test-*.db must be empty post-run" contract.
  rmSync(`${TEST_DB_FILE}-wal`, { force: true });
  rmSync(`${TEST_DB_FILE}-shm`, { force: true });

  const res = spawnSync(
    "bunx",
    ["prisma", "db", "push", "--skip-generate", "--accept-data-loss"],
    {
      env: { ...process.env, DATABASE_URL: TEST_DB_URL },
      stdio: "pipe",
      encoding: "utf8",
    },
  );
  if (res.status !== 0) {
    throw new Error(
      `[tests] prisma db push failed for ${TEST_DB_URL}\n--- stdout ---\n${res.stdout}\n--- stderr ---\n${res.stderr}`,
    );
  }
}

export async function teardown(): Promise<void> {
  rmSync(TEST_DB_FILE, { force: true });
  rmSync(`${TEST_DB_FILE}-journal`, { force: true });
  rmSync(`${TEST_DB_FILE}-wal`, { force: true });
  rmSync(`${TEST_DB_FILE}-shm`, { force: true });
}
