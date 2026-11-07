/**
 * Seed the demo workspace (idempotent).
 *
 * Wraps `ensureDemoData()` (src/lib/server/demo.ts) — the same idempotent seed
 * that runs at dev boot in DEMO_MODE. Safe to run repeatedly: the second run
 * is a no-op. Fresh clones: `bun run db:push && bun run db:seed`.
 *
 * Usage: bun run db:seed   (or: bun scripts/seed.ts)
 */
import { db } from "@/lib/db";
import { ensureDemoData } from "@/lib/server/demo";

async function main() {
  const started = Date.now();
  const { orgId, userId } = await ensureDemoData();
  await db.$disconnect();
  console.log(
    `[seed] demo workspace ready in ${Date.now() - started}ms (org=${orgId}, owner=${userId})`
  );
  console.log("[seed] login: demo@wasil.ai / demo1234");
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("[seed] failed:", err);
    process.exit(1);
  });
