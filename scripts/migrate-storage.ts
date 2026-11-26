/**
 * migrate-storage.ts — copy persisted local knowledge objects to the
 * configured storage backend, checksum-verified (ISSUE-015).
 *
 * Source is ALWAYS the local dir (STORAGE_LOCAL_DIR, default ./data/storage);
 * target is whatever STORAGE_BACKEND selects (local = nothing to do).
 * Idempotent: an object whose target sha256 already matches is skipped, so a
 * second run is a no-op. Prints one sha256-match line per file + a summary.
 *
 * Usage (react-server condition lets the script import server-only modules):
 *   bun --conditions react-server scripts/migrate-storage.ts
 */
import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { STORAGE_BACKEND, STORAGE_LOCAL_DIR } from "../src/lib/server/config";
import { getStorage } from "../src/lib/server/storage";

async function walk(dir: string, prefix = ""): Promise<string[]> {
  const out: string[] = [];
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return out; // missing dir = no objects yet
  }
  for (const e of entries) {
    const rel = prefix ? `${prefix}/${e.name}` : e.name;
    if (e.isDirectory()) out.push(...(await walk(join(dir, e.name), rel)));
    else out.push(rel);
  }
  return out;
}

const sha256 = (data: Uint8Array) => createHash("sha256").update(data).digest("hex");

async function main() {
  if (STORAGE_BACKEND !== "s3") {
    console.log(`STORAGE_BACKEND=${STORAGE_BACKEND} — target is the local backend itself; nothing to migrate.`);
    console.log("(set STORAGE_BACKEND=s3 + S3_* env to copy local objects to an S3-compatible endpoint)");
    return;
  }
  const target = getStorage();
  const keys = (await walk(STORAGE_LOCAL_DIR)).sort();
  console.log(`source: ${STORAGE_LOCAL_DIR} (${keys.length} object${keys.length === 1 ? "" : "s"})`);
  console.log(`target: ${target.kind} backend\n`);

  let copied = 0;
  let skipped = 0;
  let failed = 0;

  for (const key of keys) {
    const localBytes = new Uint8Array(await readFile(join(STORAGE_LOCAL_DIR, key)));
    const localHash = sha256(localBytes);
    try {
      const remote = await target.get(key).catch(() => null);
      if (remote && sha256(remote) === localHash) {
        console.log(`  ✓ ${key}  sha256=${localHash.slice(0, 16)}… (already in sync)`);
        skipped++;
        continue;
      }
      await target.put(key, localBytes, "application/octet-stream");
      const verify = await target.get(key);
      if (sha256(verify) !== localHash) throw new Error("post-copy checksum mismatch");
      console.log(`  ✓ ${key}  sha256=${localHash.slice(0, 16)}… copied`);
      copied++;
    } catch (e) {
      console.error(`  ✗ ${key} — ${e instanceof Error ? e.message : String(e)}`);
      failed++;
    }
  }

  console.log(`\nsummary: ${copied} copied · ${skipped} already in sync · ${failed} failed`);
  if (failed) process.exit(1);
}

main().catch((e) => {
  console.error("✗ migration failed:", e instanceof Error ? e.message : e);
  process.exit(1);
});
