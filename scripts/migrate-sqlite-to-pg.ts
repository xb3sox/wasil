/**
 * migrate-sqlite-to-pg.ts — one-shot data migration SQLite → PostgreSQL (ISSUE-014).
 *
 * Source: DATABASE_URL (SQLite — sandbox/dev default).
 * Target: TARGET_DATABASE_URL (PostgreSQL — must have had `bun run db:deploy:pg`
 *         applied first, i.e. schema exists).
 *
 * Semantics: re-runnable. Each run wipes the TARGET tables (child-first
 * TRUNCATE CASCADE inside the copy transaction) and re-copies every row from
 * the source, then prints per-table row counts for both sides and exits 1 on
 * any mismatch. The SOURCE database is opened read-only in spirit — it is
 * never written.
 *
 * Usage:
 *   bun scripts/migrate-sqlite-to-pg.ts --dry-run   # print source counts only
 *   TARGET_DATABASE_URL=postgresql://... bun scripts/migrate-sqlite-to-pg.ts
 *
 * The Postgres client is generated on demand into node_modules/.prisma/client-pg
 * (separate output, see prisma/postgres/schema.prisma) so the default SQLite
 * client the app ships with is never clobbered.
 */
import { existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const PG_CLIENT_DIR = join(root, "node_modules", ".prisma", "client-pg");

function dirname(p: string) {
  return p.slice(0, Math.max(p.lastIndexOf("/"), 0));
}

/** Copy order: FK parents before children (verified against schema.prisma relations). */
const MODELS = [
  { delegate: "user", table: "User" },
  { delegate: "organization", table: "Organization" },
  { delegate: "session", table: "Session" },
  { delegate: "emailToken", table: "EmailToken" },
  { delegate: "membership", table: "Membership" },
  { delegate: "invite", table: "Invite" },
  { delegate: "agent", table: "Agent" },
  { delegate: "agentVersion", table: "AgentVersion" },
  { delegate: "knowledgeSource", table: "KnowledgeSource" },
  { delegate: "knowledgeChunk", table: "KnowledgeChunk" },
  { delegate: "contact", table: "Contact" },
  { delegate: "conversation", table: "Conversation" },
  { delegate: "message", table: "Message" },
  { delegate: "cannedResponse", table: "CannedResponse" },
  { delegate: "label", table: "Label" },
  { delegate: "conversationLabel", table: "ConversationLabel" },
  { delegate: "lead", table: "Lead" },
  { delegate: "appointmentRequest", table: "AppointmentRequest" },
  { delegate: "usageRecord", table: "UsageRecord" },
  { delegate: "analyticsEvent", table: "AnalyticsEvent" },
  { delegate: "auditEvent", table: "AuditEvent" },
  { delegate: "apiKey", table: "ApiKey" },
  { delegate: "webhookEndpoint", table: "WebhookEndpoint" },
  { delegate: "notification", table: "Notification" },
  { delegate: "job", table: "Job" },
  { delegate: "outboxEvent", table: "OutboxEvent" },
  { delegate: "channelConnection", table: "ChannelConnection" },
] as const;

type Delegate = (typeof MODELS)[number]["delegate"];
type AnyClient = Record<Delegate, { findMany(): Promise<unknown[]>; count(): Promise<number> }> & {
  $transaction: (arg: unknown, opts?: { timeout?: number; maxWait?: number }) => Promise<unknown>;
  $executeRawUnsafe: (sql: string) => Promise<number>;
  $disconnect: () => Promise<void>;
};

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  const { PrismaClient } = await import("@prisma/client");
  const src = new PrismaClient() as unknown as AnyClient;

  console.log("── source (SQLite) row counts ──");
  const counts = new Map<string, number>();
  let total = 0;
  for (const m of MODELS) {
    const n = await src[m.delegate].count();
    counts.set(m.table, n);
    total += n;
    console.log(`  ${m.table.padEnd(22)} ${String(n).padStart(6)}`);
  }
  console.log(`  ${"TOTAL".padEnd(22)} ${String(total).padStart(6)}`);

  if (dryRun) {
    await src.$disconnect();
    console.log("\n(dry-run: target untouched)");
    return;
  }

  const targetUrl = process.env.TARGET_DATABASE_URL;
  if (!targetUrl || !/^postgres(ql)?:\/\//.test(targetUrl)) {
    console.error("\n✗ set TARGET_DATABASE_URL=postgresql://… (run with --dry-run for source counts only)");
    process.exit(1);
  }

  // Generate the pg client on demand (separate output dir — never clobbers the
  // default sqlite client).
  if (!existsSync(PG_CLIENT_DIR)) {
    console.log("\n(generating postgres client into node_modules/.prisma/client-pg …)");
    const proc = Bun.spawn(["bunx", "prisma", "generate", "--schema", "prisma/postgres/schema.prisma"], {
      cwd: root,
      stdout: "inherit",
      stderr: "inherit",
    });
    if ((await proc.exited) !== 0) {
      console.error("✗ prisma generate (postgres) failed");
      process.exit(1);
    }
  }

  const pgMod = await import(PG_CLIENT_DIR);
  const dst = new (pgMod.PrismaClient as new (opts?: { datasources?: { db: { url: string } } }) => AnyClient)({
    datasources: { db: { url: targetUrl } },
  });

  const BATCH = 500;
  let mismatch = false;

  // One interactive transaction on the target: child-first truncate, then
  // parent-first copy — atomic re-runnable semantics (a failure rolls back to
  // the previous target state, never a half-copied database).
  await (dst.$transaction as (arg: unknown, opts?: object) => Promise<void>)(
    async (tx: AnyClient) => {
      console.log("\n── target wipe (TRUNCATE child-first, CASCADE) ──");
      for (const m of [...MODELS].reverse()) {
        await tx.$executeRawUnsafe(`TRUNCATE TABLE "${m.table}" CASCADE;`);
      }
      console.log("\n── copy (parent-first, batches of " + BATCH + ") ──");
      for (const m of MODELS) {
        const rows = await src[m.delegate].findMany();
        for (let i = 0; i < rows.length; i += BATCH) {
          // @ts-expect-error dynamic delegate createMany
          await tx[m.delegate].createMany({ data: rows.slice(i, i + BATCH) });
        }
        console.log(`  ${m.table.padEnd(22)} copied ${String(rows.length).padStart(6)}`);
      }
    },
    { timeout: 600_000, maxWait: 60_000 },
  );

  console.log("\n── verification: source vs target ──");
  for (const m of MODELS) {
    const srcN = counts.get(m.table) ?? 0;
    const dstN = await dst[m.delegate].count();
    const ok = srcN === dstN;
    if (!ok) mismatch = true;
    console.log(`  ${m.table.padEnd(22)} src=${String(srcN).padStart(6)}  dst=${String(dstN).padStart(6)}  ${ok ? "✓" : "✗ MISMATCH"}`);
  }

  await src.$disconnect();
  await dst.$disconnect();
  if (mismatch) {
    console.error("\n✗ row-count mismatch — target left truncated+copied, investigate before cutover");
    process.exit(1);
  }
  console.log(`\n✓ all ${MODELS.length} tables match — migration complete`);
}

main().catch((e) => {
  console.error("✗ migration failed:", e instanceof Error ? e.message : e);
  process.exit(1);
});
