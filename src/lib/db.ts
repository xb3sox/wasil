import { PrismaClient } from '@prisma/client'

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined
}

export const db =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: ['warn', 'error'],
  })

// SQLite hardening until ISSUE-014 (Postgres): WAL is persistent in the db
// file; busy_timeout is per-connection best-effort (it lands on the pooled
// connection that first executes). `PRAGMA journal_mode` RETURNS a result
// row, so it must go through $queryRawUnsafe — $executeRawUnsafe rejects
// statements that return results on SQLite.
void db.$queryRawUnsafe("PRAGMA journal_mode=WAL;").catch(() => {});
void db.$queryRawUnsafe("PRAGMA busy_timeout=5000;").catch(() => {});
// R3 (PF-4): synchronous=NORMAL is the safe durability level under WAL (no
// corruption on power loss; at worst the last transactions roll back) and
// cuts per-commit fsync. Pair it with connection_limit=1 in DATABASE_URL so
// busy_timeout lands on the ONE pooled connection deterministically instead
// of being first-executor best-effort.
void db.$queryRawUnsafe("PRAGMA synchronous=NORMAL;").catch(() => {});

// Audit r2 (FN-4): ingest is synchronous in-request — a crash/restart mid-
// embedding used to strand KnowledgeSource rows in PROCESSING forever (never
// retrieved by RAG, polled by the UI every 3s, reprocessable only by hand).
// Boot marks any such row FAILED with the standard retry copy; idempotent.
void db.knowledgeSource
  .updateMany({
    where: { status: "PROCESSING" },
    data: { status: "FAILED", error: "انقطعت المعالجة بسبب إعادة تشغيل الخدمة — أعد المعالجة", lastProcessedAt: new Date() },
  })
  .catch(() => {});

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = db
