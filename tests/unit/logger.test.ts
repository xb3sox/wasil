import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { acceptRequestId, logDebug, logError, logInfo, logWarn, newRequestId } from "@/lib/server/logger";

/**
 * ISSUE-031 unit suite — structured logger redaction matrix (QA-6).
 * Pins src/lib/server/logger.ts: PII redaction happens at the EMITTER, so any
 * new call site is covered by default (ISSUE-018 requirement 5):
 *  - key redaction: pass(word|wd)/secret/token/authorization/api[-_]key/
 *    cookie/credential (case-insensitive, substring) → "[redacted]";
 *  - string value redaction: Bearer tokens → "[redacted:token]", emails →
 *    "[redacted:email]", Saudi mobiles (+9665…/05…/9665…) → "[redacted:phone]"
 *    — applied to field strings, Error messages/stacks AND the msg itself;
 *  - caps: objects deeper than MAX_DEPTH(6) collapse to "[depth-limit]",
 *    arrays truncate at 50 entries, circulars → "[circular]" (no crash);
 *  - unserializable values (function/symbol) → "[unserializable]", bigint →
 *    string; every line stays single-line JSON.
 *
 * The module exports only the log* funnels (sanitize is private), so the
 * matrix is pinned through the emitted stdout/stderr JSON lines.
 */

type JsonLine = Record<string, unknown>;

let lines: string[];

beforeEach(() => {
  lines = [];
  vi.spyOn(console, "log").mockImplementation((...args: unknown[]) => {
    lines.push(String(args[0]));
  });
  vi.spyOn(console, "warn").mockImplementation((...args: unknown[]) => {
    lines.push(String(args[0]));
  });
  vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => {
    lines.push(String(args[0]));
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

/** Parses the LAST emitted line (each emit call produces exactly one line). */
function lastLine(): JsonLine {
  expect(lines.length).toBeGreaterThan(0);
  const raw = lines.at(-1) as string;
  expect(raw.split("\n")).toHaveLength(1); // single-line JSON contract
  return JSON.parse(raw) as JsonLine;
}

describe("logger — key redaction (logger.ts:60,100-102)", () => {
  it("redacts secret-shaped keys case-insensitively, as substring matches", () => {
    logInfo("key matrix", {
      password: "hunter2",
      passwd: "hunter2",
      PASSWORD: "hunter2",
      token: "tok",
      accessToken: "tok2",
      authorization: "Bearer x",
      apiKey: "key1",
      "api-key": "key2",
      api_key: "key3",
      clientSecret: "sec",
      cookie: "sid",
      credentials: "creds",
      SECRET_HEADER: "sec2",
    });
    const line = lastLine();
    for (const key of [
      "password", "passwd", "PASSWORD", "token", "accessToken", "authorization",
      "apiKey", "api-key", "api_key", "clientSecret", "cookie", "credentials", "SECRET_HEADER",
    ]) {
      expect(line[key]).toBe("[redacted]");
    }
  });

  it("leaves non-secret keys untouched", () => {
    logInfo("plain keys", { count: 3, userId: "u_1", authorized: true });
    const line = lastLine();
    expect(line.count).toBe(3);
    expect(line.userId).toBe("u_1");
    // "authorized" does NOT contain the whole word "authorization".
    expect(line.authorized).toBe(true);
  });
});

describe("logger — string value redaction (logger.ts:61-67)", () => {
  it("masks Bearer tokens, emails and Saudi phone numbers inside field strings", () => {
    logInfo("leaky fields", {
      note: "call Bearer sk.abc123 or mail owner@wasil.sa at +966501234567 / 0512345678",
    });
    const line = lastLine();
    const note = line.note as string;
    expect(note).toContain("[redacted:token]");
    expect(note).toContain("[redacted:email]");
    expect(note.match(/\[redacted:phone\]/g)).toHaveLength(2);
    expect(note).not.toContain("Bearer");
    expect(note).not.toContain("@wasil.sa");
    expect(note).not.toContain("0501234567");
    expect(note).not.toContain("966501234567");
  });

  it("redacts the msg itself too — the emitter never prints raw PII", () => {
    logWarn("login failed for user john@doe.com (0532123456)");
    const line = lastLine();
    expect(line.level).toBe("warn");
    expect(line.msg).toContain("[redacted:email]");
    expect(line.msg).toContain("[redacted:phone]");
    expect(line.msg).not.toContain("john@doe.com");
    expect(line.msg).not.toContain("0532123456");
  });

  it("redacts international E.164 and generic national numbers (not just Saudi)", () => {
    logInfo("contact sheet", {
      note: "us +14155551234 · uk 0201234567 · saudi +966501234567",
    });
    const line = lastLine();
    const note = line.note as string;
    // One mask per number — the layered regexes never double-mask a span.
    expect(note.match(/\[redacted:phone\]/g)).toHaveLength(3);
    expect(note).not.toContain("+14155551234");
    expect(note).not.toContain("0201234567");
    expect(note).not.toContain("+966501234567");
  });

  it("redacts Error messages and stacks passed as fields (HttpError-shaped fields survive)", () => {
    const err = Object.assign(new Error("payment failed for 0512345678 with Bearer pk_live_abc"), {
      code: "PAYMENT",
      status: 402,
    });
    logError("checkout error", { err });
    const line = lastLine();
    const serialized = line.err as Record<string, unknown>;
    expect(serialized.name).toBe("Error");
    expect(serialized.message).toContain("[redacted:phone]");
    expect(serialized.message).toContain("[redacted:token]");
    expect(serialized.code).toBe("PAYMENT");
    expect(serialized.status).toBe(402);
    expect(serialized.stack).toContain("[redacted:token]");
    expect(JSON.stringify(line)).not.toContain("0512345678");
    expect(JSON.stringify(line)).not.toContain("Bearer pk_live_abc");
  });
});

describe("logger — structural caps (logger.ts:69-104)", () => {
  it("collapses objects deeper than MAX_DEPTH (6) to [depth-limit]", () => {
    let deep: Record<string, unknown> = { leaf: true };
    for (let i = 0; i < 8; i++) deep = { a: deep };
    logDebug("deep", deep);
    const line = lastLine();
    // Six hops down from the fields root, the subtree is cut off.
    let node = line;
    for (let i = 0; i < 6; i++) node = node.a as JsonLine;
    expect(node).toBe("[depth-limit]");
  });

  it("truncates arrays at MAX_ARRAY (50) entries", () => {
    logInfo("long array", { arr: Array.from({ length: 60 }, (_, i) => `item-${i}`) });
    const line = lastLine();
    const arr = line.arr as string[];
    expect(arr).toHaveLength(50);
    expect(arr[0]).toBe("item-0");
    expect(arr.at(-1)).toBe("item-49");
    expect(JSON.stringify(line)).not.toContain("item-59");
  });

  it("survives circular structures — marked [circular], no crash, still one JSON line", () => {
    const circular: Record<string, unknown> = { name: "loop" };
    circular.self = circular;
    const holder: Record<string, unknown> = { circular, label: "x" };
    holder.loop = holder;
    logInfo("circular", holder);
    const line = lastLine();
    expect((line.circular as Record<string, unknown>).self).toBe("[circular]");
    expect(line.loop).toBe("[circular]");
    expect(line.label).toBe("x");
  });

  it("maps unserializable values to [unserializable] and bigints to strings", () => {
    logInfo("odd values", {
      fn: () => "nope",
      sym: Symbol("nope"),
      big: BigInt(123),
      nul: null,
    });
    const line = lastLine();
    expect(line.fn).toBe("[unserializable]");
    expect(line.sym).toBe("[unserializable]");
    expect(line.big).toBe("123");
    expect(line.nul).toBeNull();
  });
});

describe("logger — request-id helpers (logger.ts:41-54)", () => {
  it("newRequestId returns a UUID", () => {
    expect(newRequestId()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
  });

  it("acceptRequestId echoes a sanitized inbound id and replaces anything else", () => {
    expect(acceptRequestId("req-42_ABC")).toBe("req-42_ABC");
    // Invalid charset/space/over-length ⇒ a fresh UUID, never the raw value.
    for (const bad of ["bad id!", "<script>", "x".repeat(65), ""]) {
      const rid = acceptRequestId(bad);
      expect(rid).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
      expect(rid).not.toBe(bad);
    }
    expect(acceptRequestId(null)).toMatch(/^[0-9a-f-]{36}$/i);
  });
});
