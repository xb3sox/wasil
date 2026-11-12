/* eslint-disable no-console */
// Quick read-only DB inspector for publish-safety checks (WAL/demo agent).
import { Database } from "bun:sqlite";

const path = process.argv[2] ?? "db/custom.db";
const db = new Database(path, { readonly: true });

const tables = db
  .query("SELECT name FROM sqlite_master WHERE type='table'")
  .all()
  .map((r) => r.name as string);
console.log("tables:", tables.join(","));

const agentTable = tables.find((t) => /agent/i.test(t));
if (agentTable) {
  const cols = db.query(`PRAGMA table_info(${agentTable})`).all() as Array<{
    name: string;
  }>;
  const hasPublicId = cols.some((c) => c.name === "publicId");
  const select = hasPublicId
    ? "SELECT id, publicId FROM Agent"
    : "SELECT id FROM Agent";
  const rows = db.query(select).all();
  console.log("agents:", JSON.stringify(rows).slice(0, 800));
  const demo = db
    .query("SELECT COUNT(*) c FROM Agent WHERE id='public-demo' OR publicId='public-demo'")
    .get();
  console.log("public-demo present:", demo);
}
console.log("db path:", path);
