import { describe, expect, it } from "vitest";
import { parseJson, stringifyJson } from "@/lib/server/json";
import { decryptField, encryptField, sha256Field } from "@/lib/server/crypto";
import { HttpError } from "@/lib/server/http";

/**
 * ISSUE-031 unit suite — JSON column helpers + AES-256-GCM field encryption.
 * Pins: src/lib/server/json.ts:1-13; src/lib/server/crypto.ts:65-74
 * (encryptField), :82-104 (decryptField fail-closed), :107 (sha256Field).
 * AUTH_SECRET is provided by tests/setup/env.ts so the real scrypt-derived
 * key is exercised (dev passthrough mode is covered separately below).
 */

describe("parseJson / stringifyJson (json.ts:1-13)", () => {
  it("returns the fallback for null/undefined/empty input", () => {
    expect(parseJson<string | null>(null, "fb")).toBe("fb");
    expect(parseJson<string | null>(undefined, "fb")).toBe("fb");
    expect(parseJson<string>("", "fb")).toBe("fb");
  });

  it("returns the fallback for invalid JSON", () => {
    expect(parseJson<number>("{not json", 42)).toBe(42);
  });

  it("returns the fallback when the JSON value is null", () => {
    expect(parseJson<string>("null", "fb")).toBe("fb");
  });

  it("parses valid JSON objects/arrays", () => {
    expect(parseJson<{ a: number }>('{"a":1}', { a: 0 })).toEqual({ a: 1 });
    expect(parseJson<number[]>("[1,2]", [])).toEqual([1, 2]);
  });

  it("stringifyJson serializes undefined/null to the string 'null'", () => {
    expect(stringifyJson(undefined)).toBe("null");
    expect(stringifyJson(null)).toBe("null");
  });

  it("stringifyJson round-trips objects", () => {
    expect(JSON.parse(stringifyJson({ a: 1 }))).toEqual({ a: 1 });
  });
});

describe("encryptField / decryptField (crypto.ts:65-104)", () => {
  it("round-trips a secret with the enc1: version prefix", () => {
    const plain = "whsec_vitest_123456";
    const stored = encryptField(plain);
    expect(stored.startsWith("enc1:")).toBe(true);
    expect(decryptField(stored)).toBe(plain);
  });

  it("uses a fresh IV per write — same plaintext yields different ciphertexts", () => {
    expect(encryptField("same-secret")).not.toBe(encryptField("same-secret"));
  });

  it("is idempotent for already-encrypted values (no double-wrap)", () => {
    const once = encryptField("totpsecret");
    expect(encryptField(once)).toBe(once);
  });

  it("passes empty strings through unchanged", () => {
    expect(encryptField("")).toBe("");
    expect(decryptField("")).toBe("");
  });

  it("decrypts legacy plaintext rows as-is (no enc1: prefix)", () => {
    expect(decryptField("legacy-plain-token")).toBe("legacy-plain-token");
  });

  it("fails CLOSED on tampered ciphertext — HttpError 500 INTERNAL, never garbage", () => {
    const stored = encryptField("webhook-secret-value");
    const body = stored.slice("enc1:".length);
    // Corrupt the blob: prepend a flipped base64 char and drop the last —
    // the mutation lands in the IV-prefix region. GCM must fail closed on
    // ANY bit change, wherever it lands.
    const last = body.at(-1) as string;
    const flipped = (last === "A" ? "B" : "A") + body.slice(0, -1);
    expect(() => decryptField(`enc1:${flipped}`)).toThrowError(HttpError);
    try {
      decryptField(`enc1:${flipped}`);
    } catch (e) {
      const err = e as HttpError;
      expect(err.code).toBe("INTERNAL");
      expect(err.status).toBe(500);
    }
  });

  it("fails closed on truncated blobs", () => {
    expect(() => decryptField("enc1:AAAA")).toThrowError(HttpError);
  });
});

describe("sha256Field (crypto.ts:107)", () => {
  it("produces the known SHA-256 hex digest", () => {
    expect(sha256Field("abc")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });
});
