import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// #28: brand strings that feed key derivation or hashing are frozen ids. The
// audit hash prefix must match between the API and migration 0022's backfill.
const read = (relative: string): string =>
  readFileSync(fileURLToPath(new URL(relative, import.meta.url)), "utf8");

const vault = read("../modules/tools/secrets-vault.ts");
const auditService = read("../modules/audit/service.ts");
const migration = read("../../../db/migrations/0022_phase_3_slice_1.sql");

describe("frozen derivation constants (#28)", () => {
  it("vault HKDF labels use wasil ids", () => {
    expect(vault).toContain('const KEY_INFO = "wasil-aes-256-gcm-v1";');
    expect(vault).toContain('const KEY_SALT = "wasil-secrets-vault";');
  });

  it("audit service and migration 0022 share the wasil-audit-v1 prefix", () => {
    expect(auditService).toContain("`wasil-audit-v1:${");
    expect(migration).toContain("'wasil-audit-v1:' || payload");
  });

  it("no relluma ids remain in derivation inputs", () => {
    for (const source of [vault, auditService, migration]) {
      expect(source.toLowerCase()).not.toContain("relluma");
    }
  });
});
