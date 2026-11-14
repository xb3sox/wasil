import "server-only";
import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { randomBytes } from "node:crypto";

/**
 * Knowledge raw-file storage (ISSUE-048 — local backend of ISSUE-015).
 *
 * Interface-first so the ISSUE-015 remainder can add an s3-compatible backend
 * behind STORAGE_BACKEND without touching call sites. Object keys are generated
 * here (never derived from user input) and persisted in
 * `KnowledgeSource.location` as `knowledge/<orgId>/<epoch>-<rand>.<ext>`;
 * deletion is idempotent.
 *
 * LIMITATION (ISSUE-017): the local backend writes under `db/storage/` on this
 * node only — fine for the sandbox and single-instance deployments; multi-instance
 * or ephemeral-filesystem deployments need the s3 backend (ISSUE-015 remainder).
 */

export interface ObjectStorage {
  put(key: string, data: Buffer): Promise<void>;
  get(key: string): Promise<Buffer>;
  delete(key: string): Promise<void>;
  exists(key: string): Promise<boolean>;
}

/** Collision-proof key for a new org-scoped object. Caller persists it in KnowledgeSource.location. */
export function newObjectKey(orgId: string, ext: string): string {
  const safeExt = /^[a-z0-9]{1,8}$/i.test(ext) ? ext.toLowerCase() : "bin";
  const safeOrg = orgId.replace(/[^a-zA-Z0-9_-]/g, "");
  return `knowledge/${safeOrg}/${Date.now().toString(36)}-${randomBytes(6).toString("hex")}.${safeExt}`;
}

const LOCAL_ROOT = join(process.cwd(), "db", "storage");

function localPath(key: string): string {
  // Keys come from newObjectKey or the DB — reject traversal-shaped values early.
  if (!key || key.includes("..") || key.startsWith("/")) throw new Error("INVALID_OBJECT_KEY");
  return join(LOCAL_ROOT, key);
}

const local: ObjectStorage = {
  async put(key, data) {
    const p = localPath(key);
    mkdirSync(dirname(p), { recursive: true });
    writeFileSync(p, data, { mode: 0o600 });
  },
  async get(key) {
    return readFileSync(localPath(key));
  },
  async delete(key) {
    try {
      unlinkSync(localPath(key));
    } catch {
      /* already gone — delete is idempotent */
    }
  },
  async exists(key) {
    return existsSync(localPath(key));
  },
};

/**
 * Active backend — local filesystem under `db/storage/`. The s3-compatible
 * backend remains reserved for the ISSUE-015 remainder; when it lands it
 * slots in behind this export without touching call sites (same fail-soft
 * philosophy as config.ts: never crash the sandbox boot).
 */
export const storage: ObjectStorage = local;
