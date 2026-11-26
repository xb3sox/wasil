/**
 * sync-pg-schema.ts — derive prisma/postgres/schema.prisma from the canonical
 * prisma/schema.prisma (ISSUE-014).
 *
 * One schema source of truth: the canonical file stays SQLite (sandbox/dev
 * default, D41). This script renders the Postgres twin by swapping ONLY the
 * datasource provider and the generator output (so both clients can coexist
 * in node_modules/.prisma). Everything else must stay byte-identical —
 * `--check` verifies that and exits 1 on drift (wire it into review gates).
 *
 * Usage:
 *   bun scripts/sync-pg-schema.ts           # write prisma/postgres/schema.prisma
 *   bun scripts/sync-pg-schema.ts --check   # CI/review gate: diff only, exit 1 on drift
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");
const canonicalPath = join(root, "prisma/schema.prisma");
const pgPath = join(root, "prisma/postgres/schema.prisma");

const canonical = readFileSync(canonicalPath, "utf8");

// Provider swap inside the datasource block only.
if (!/provider\s*=\s*"sqlite"/.test(canonical)) {
  console.error("✗ canonical prisma/schema.prisma is not provider=\"sqlite\" — refusing to derive");
  process.exit(1);
}

const header = `// GENERATED from prisma/schema.prisma by scripts/sync-pg-schema.ts (ISSUE-014, D41).
// Do not edit — models must stay byte-identical to the canonical schema.
// Regenerate with: bun run db:sync-pg   Drift gate: bun run db:sync-pg:check

`;

const derived = canonical
  .replace(/provider\s*=\s*"sqlite"/, 'provider = "postgresql"')
  .replace(
    /generator client \{\n(\s*)provider = "prisma-client-js"\n/,
    // Separate output so `prisma generate` for pg never clobbers the default
    // (SQLite) client the app ships with — scripts/migrate-sqlite-to-pg.ts
    // imports the pg client from this path.
    'generator client {\n$1provider = "prisma-client-js"\n$1output   = "../node_modules/.prisma/client-pg"\n',
  );

if (!/output\s*=\s*"\.\.\/node_modules\/\.prisma\/client-pg"/.test(derived)) {
  console.error("✗ failed to inject pg generator output — generator block shape changed?");
  process.exit(1);
}

const expected = header + derived;

if (process.argv.includes("--check")) {
  const current = existsSync(pgPath) ? readFileSync(pgPath, "utf8") : null;
  if (current === expected) {
    console.log("✓ prisma/postgres/schema.prisma in sync with canonical schema");
    process.exit(0);
  }
  console.error("✗ prisma/postgres/schema.prisma is stale or missing — run: bun run db:sync-pg");
  process.exit(1);
}

mkdirSync(dirname(pgPath), { recursive: true });
writeFileSync(pgPath, expected);
console.log(`✓ wrote ${join("prisma", "postgres", "schema.prisma")} (provider=postgresql, client-pg output)`);
