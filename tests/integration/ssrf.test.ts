import { describe, expect, it } from "vitest";
import { assertSafeWebhookUrl } from "@/lib/server/ingest";
import { HttpError } from "@/lib/server/http";

/**
 * ISSUE-031 integration suite — SSRF blocklist for user-registered webhook
 * URLs (server later dereferences them from the delivery path).
 * Pins: src/lib/server/ingest.ts:178-189 (BLOCKED_HOST_PATTERNS), :192-210
 * (isPrivateIp — loopback/private/link-local/CGNAT/IPv4-mapped-IPv6, unknown
 * family fails closed), :227-248 (assertSafeWebhookUrl — HTTP(S)-only scheme,
 * hostname range check; pure — no DNS, no network).
 */

const expectBlocked = (url: string) => {
  try {
    assertSafeWebhookUrl(url);
  } catch (e) {
    const err = e as HttpError;
    expect(err).toBeInstanceOf(HttpError);
    expect(err.status).toBe(400);
    expect(err.code).toBe("VALIDATION");
    return;
  }
  throw new Error(`[tests] expected ${url} to be rejected by the SSRF blocklist`);
};

describe("assertSafeWebhookUrl (ingest.ts:227) — rejects internal targets", () => {
  it("rejects loopback and localhost hostnames", () => {
    expectBlocked("http://127.0.0.1:8080/admin");
    expectBlocked("http://localhost:3000/api");
    expectBlocked("http://LOCALHOST/x"); // case-insensitive
  });

  it("rejects RFC1918 private ranges", () => {
    expectBlocked("http://10.1.2.3/hook");
    expectBlocked("http://192.168.1.10/hook");
    expectBlocked("http://172.16.0.9/hook");
    expectBlocked("http://172.31.255.1/hook");
  });

  it("rejects the cloud-metadata endpoint (SSRF crown jewel)", () => {
    expectBlocked("http://169.254.169.254/latest/meta-data/");
  });

  it("rejects unspecified and IPv6 loopback literals", () => {
    expectBlocked("http://0.0.0.0/hook");
    expectBlocked("http://[::1]/hook");
  });

  it("rejects IPv4-mapped/compatible IPv6 literals in every spelling (ISSUE-039)", () => {
    // WHATWG canonicalizes embedded IPv4 to hex and keeps brackets
    // ([::ffff:10.0.0.1] → hostname "[::ffff:a00:1]") — every mapped/compatible
    // spelling must normalize to the embedded dotted-quad before the range check.
    expectBlocked("http://[::ffff:10.0.0.1]/"); // mapped, dotted input → hex hostname
    expectBlocked("http://[::FFFF:169.254.169.254]/"); // uppercase → metadata
    expectBlocked("http://[::ffff:a00:1]/"); // hex-canonical form as URL emits it
    expectBlocked("http://[0:0:0:0:0:ffff:10.0.0.1]/"); // expanded form → compresses to ::ffff:a00:1
    expectBlocked("http://[::10.0.0.1]/"); // IPv4-compatible dotted form
    expectBlocked("http://[::a00:1]/"); // IPv4-compatible hex form
  });

  it("rejects CGNAT (100.64/10) and reserved/multicast space", () => {
    expectBlocked("http://100.64.0.1/hook");
    expectBlocked("http://224.0.0.1/hook");
  });

  it("rejects .local / metadata.* hostnames", () => {
    expectBlocked("http://myhost.local/hook");
    expectBlocked("http://metadata.google.internal/computeMetadata/v1/");
  });

  it("rejects non-HTTP(S) schemes", () => {
    expectBlocked("ftp://example.com/hook");
    expectBlocked("file:///etc/passwd");
  });

  it("rejects unparseable URLs", () => {
    expectBlocked("not a url");
  });
});

describe("assertSafeWebhookUrl — allows legitimate public targets", () => {
  it("accepts public hostnames over HTTP(S)", () => {
    expect(() => assertSafeWebhookUrl("https://example.com/webhook")).not.toThrow();
    expect(() => assertSafeWebhookUrl("http://api.public.example.sa/hook")).not.toThrow();
  });

  it("accepts public IP literals and boundary-adjacent non-private ranges", () => {
    expect(() => assertSafeWebhookUrl("https://93.184.216.34/hook")).not.toThrow();
    expect(() => assertSafeWebhookUrl("http://172.32.0.1/hook")).not.toThrow(); // outside 172.16/12
    expect(() => assertSafeWebhookUrl("http://11.0.0.1/hook")).not.toThrow(); // public (DoD space)
  });

  it("accepts public IPv6 literals (mapped-form normalization must not over-block)", () => {
    expect(() => assertSafeWebhookUrl("http://[2606:4700::1111]/hook")).not.toThrow(); // Cloudflare public
    expect(() => assertSafeWebhookUrl("http://[2001:db8::1]/hook")).not.toThrow(); // documentation range
  });
});
