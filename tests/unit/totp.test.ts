import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHmac } from "node:crypto";
import { generateTotpSecret, otpauthUri, verifyTotp } from "@/lib/server/totp";

/**
 * ISSUE-031 unit suite — local RFC 6238 TOTP (SHA-1 / 6 digits / 30 s) + base32
 * (QA-3). Pins src/lib/server/totp.ts: verifyTotp accepts the code for the
 * CURRENT step and ±1 step of clock drift, rejects ±2 steps and malformed
 * input, and otpauthUri keeps the authenticator-app contract (issuer, label,
 * secret, algorithm/digits/period params).
 *
 * verifyTotp reads Date.now() internally, so the suite pins a known instant via
 * fake timers and COMPUTES the expected code in-test with the same RFC 6238
 * algorithm (HMAC-SHA1 over the big-endian counter, dynamic truncation,
 * mod 1e6) — no hardcoded magic. The in-test computer is itself validated
 * against the published RFC 6238 SHA-1 test vector (secret "1234567890…" at
 * T=59 → 287082).
 */

const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

/** RFC 4648 base32 decode (mirrors the module's normalizing decoder). */
function b32decode(secret: string): Buffer {
  const clean = secret.toUpperCase().replace(/[\s=-]/g, "");
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const char of clean) {
    const idx = B32.indexOf(char);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

/** RFC 6238 HOTP/TOTP value at an absolute 30 s step counter. */
function totpAt(secret: string, counter: number): string {
  const key = b32decode(secret);
  const buf = Buffer.alloc(8);
  buf.writeUInt32BE(Math.floor(counter / 0x100000000), 0);
  buf.writeUInt32BE(counter >>> 0, 4);
  const hmac = createHmac("sha1", key).update(buf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const code =
    ((hmac[offset] & 0x7f) << 24) | ((hmac[offset + 1] & 0xff) << 16) | ((hmac[offset + 2] & 0xff) << 8) | (hmac[offset + 3] & 0xff);
  return String(code % 1_000_000).padStart(6, "0");
}

/** 6-digit code for a base32 secret at unix time `seconds`. */
const codeAt = (secret: string, seconds: number) => totpAt(secret, Math.floor(seconds / 30));

/** The RFC 6238 reference secret "12345678901234567890" in base32. */
const RFC_SECRET = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("base32 (totp.ts:10-45)", () => {
  it("generateTotpSecret emits padded-free RFC 4648 alphabet (A–Z, 2–7) at 32 chars for 20 bytes", () => {
    for (let i = 0; i < 10; i++) {
      const secret = generateTotpSecret();
      expect(secret).toMatch(/^[A-Z2-7]{32}$/);
    }
  });

  it("roundtrip: a generated secret verifies codes computed from an independent base32 decode", () => {
    const secret = generateTotpSecret();
    // 2025-07-15T10:00:00Z — an arbitrary fixed instant.
    const t = 1_752_573_600;
    vi.setSystemTime(new Date(t * 1000));
    // If the module's decoder disagreed with this decoder about the generated
    // alphabet output, the computed code would not verify.
    expect(verifyTotp(secret, codeAt(secret, t))).toBe(true);
  });

  it("normalizes case, spaces and '=' padding before decoding", () => {
    const secret = RFC_SECRET;
    const t = 59; // counter 1
    vi.setSystemTime(new Date(t * 1000));
    const mangled = ` ${secret.toLowerCase().slice(0, 16)}=${secret.toLowerCase().slice(16)} `;
    expect(verifyTotp(mangled, "287082")).toBe(true);
  });
});

describe("verifyTotp (totp.ts:60-71)", () => {
  it("computes the RFC 6238 SHA-1 vector in-test: secret 1234567890… at T=59 → 287082", () => {
    expect(codeAt(RFC_SECRET, 59)).toBe("287082"); // self-check of the test computer
    vi.setSystemTime(new Date(59_000));
    expect(verifyTotp(RFC_SECRET, "287082")).toBe(true);
  });

  it("accepts the code for the CURRENT 30 s step", () => {
    const t = 1_752_573_600; // counter = 58419120
    vi.setSystemTime(new Date(t * 1000));
    const code = codeAt(RFC_SECRET, t);
    expect(code).toMatch(/^\d{6}$/);
    expect(verifyTotp(RFC_SECRET, code)).toBe(true);
  });

  it("accepts ±1 step of clock drift (totp.ts:64 — window defaults to 1)", () => {
    const t = 1_752_573_600;
    vi.setSystemTime(new Date(t * 1000));
    expect(verifyTotp(RFC_SECRET, codeAt(RFC_SECRET, t - 30))).toBe(true); // previous step
    expect(verifyTotp(RFC_SECRET, codeAt(RFC_SECRET, t + 30))).toBe(true); // next step
  });

  it("rejects ±2 steps — beyond the ±1 drift window", () => {
    const t = 1_752_573_600;
    vi.setSystemTime(new Date(t * 1000));
    const tooOld = codeAt(RFC_SECRET, t - 60);
    const tooNew = codeAt(RFC_SECRET, t + 60);
    // Guard the guard: at this pinned instant those codes genuinely differ
    // from everything inside the accepted window (else the pin is vacuous).
    expect(tooOld).not.toBe(codeAt(RFC_SECRET, t));
    expect(tooNew).not.toBe(codeAt(RFC_SECRET, t));
    expect(verifyTotp(RFC_SECRET, tooOld)).toBe(false);
    expect(verifyTotp(RFC_SECRET, tooNew)).toBe(false);
  });

  it("rejects short, long, non-numeric and empty codes without throwing", () => {
    vi.setSystemTime(new Date(59_000));
    expect(verifyTotp(RFC_SECRET, "12345")).toBe(false); // short
    expect(verifyTotp(RFC_SECRET, "1234567")).toBe(false); // long
    expect(verifyTotp(RFC_SECRET, "abcdef")).toBe(false); // non-numeric
    expect(verifyTotp(RFC_SECRET, "")).toBe(false); // empty
    expect(verifyTotp(RFC_SECRET, "12ab34")).toBe(false); // strips to 4 digits
    expect(verifyTotp(RFC_SECRET, "28 70 82")).toBe(true); // separators stripped to 6 digits
  });
});

describe("otpauthUri (totp.ts:74-78)", () => {
  it("keeps the authenticator-app contract: totp scheme, issuer label, secret + params", () => {
    const secret = RFC_SECRET;
    const uri = otpauthUri(secret, "owner@wasil.sa");
    expect(uri.startsWith("otpauth://totp/")).toBe(true);
    // Label = encodeURIComponent(`${issuer}:${account}`) with the default issuer.
    const label = uri.slice("otpauth://totp/".length, uri.indexOf("?"));
    expect(decodeURIComponent(label)).toBe("Wasil AI:owner@wasil.sa");
    const params = new URL(uri).searchParams;
    expect(params.get("secret")).toBe(secret);
    expect(params.get("issuer")).toBe("Wasil AI");
    expect(params.get("algorithm")).toBe("SHA1");
    expect(params.get("digits")).toBe("6");
    expect(params.get("period")).toBe("30");
  });

  it("honors a custom issuer in both label and param", () => {
    const uri = otpauthUri(RFC_SECRET, "a@b.co", "Acme");
    expect(decodeURIComponent(uri.slice("otpauth://totp/".length, uri.indexOf("?")))).toBe("Acme:a@b.co");
    expect(new URL(uri).searchParams.get("issuer")).toBe("Acme");
  });
});
