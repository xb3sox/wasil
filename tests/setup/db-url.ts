import path from "node:path";

/**
 * Throwaway SQLite database for one vitest run (ISSUE-031 requirement 3).
 * Absolute path so neither `prisma db push` (globalSetup, resolves relative
 * to prisma/schema.prisma) nor the PrismaClient in test workers can resolve
 * it against a different directory. Deleted by globalSetup before the run
 * and by teardown after it — `ls db/test-*.db` must be empty post-run.
 */
export const TEST_DB_FILE = path.resolve(process.cwd(), "db/test-vitest.db");
export const TEST_DB_URL = `file:${TEST_DB_FILE}`;
