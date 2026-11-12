/* eslint-disable no-console */
// Merge the SQLite WAL into the main DB file and truncate the WAL.
//
// Why (ISSUE-071): the platform publish packaging step copies db/ files with
// `cp -a` while the server may still be writing. With WAL mode, most recent
// writes live in custom.db-wal (observed 1.85MB vs a 430KB main file) and a
// concurrent copy can tear it. Checkpointing repeatedly during a publish
// build keeps the WAL (near-)empty so the packaged DB is always
// self-consistent, even if only the main file is inspected/restored.
//
// Safe to run at any time: a checkpoint on a quiet DB is a no-op, and it
// never blocks readers for longer than a normal write.
import { Database } from "bun:sqlite";

const db = new Database("db/custom.db");
const result = db.query("PRAGMA wal_checkpoint(TRUNCATE)").get() as
  | { busy: number; log: number; checkpointed: number }
  | undefined;
console.log(
  `[db-checkpoint] busy=${result?.busy} log=${result?.log} checkpointed=${result?.checkpointed}`,
);
db.close();
