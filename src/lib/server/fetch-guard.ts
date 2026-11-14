import "server-only";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { HttpError } from "./http";
import { API_ERROR_CODES } from "@/lib/types";

const BLOCKED_HOST_PATTERNS = [
  /^localhost$/i,
  /^127\./,
  /^10\./,
  /^192\.168\./,
  /^172\.(1[6-9]|2\d|3[01])\./,
  /^169\.254\./,
  /^0\./,
  /^\[?::1\]?$/,
  /\.local$/i,
  /^metadata\./i,
];

/** IPv4/IPv6 private, link-local, loopback, CGNAT and reserved ranges (incl. IPv4-mapped IPv6). */
function isPrivateIp(ip: string): boolean {
  if (isIP(ip) === 6) {
    const lower = ip.toLowerCase();
    if (lower === "::1" || lower === "::") return true;
    // IPv4-mapped (::ffff:0:0/96) and IPv4-compatible (::/96) literals embed an
    // IPv4 address in the low 32 bits. WHATWG URL canonicalization emits the
    // hex-compressed form (`::ffff:a00:1` for `::ffff:10.0.0.1`), while raw
    // input may use the dotted-quad style — normalize BOTH to dotted-quad and
    // recurse into the IPv4 branch (ISSUE-039: the dotted-only regex let the
    // hex-canonical form bypass the blocklist).
    const mapped = lower.match(/^::(?:ffff:)?(\d{1,3}(?:\.\d{1,3}){3})$/);
    if (mapped) return isPrivateIp(mapped[1]);
    const mappedHex = lower.match(/^::(?:ffff:)?([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
    if (mappedHex) {
      const hi = parseInt(mappedHex[1], 16);
      const lo = parseInt(mappedHex[2], 16);
      return isPrivateIp(`${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`);
    }
    if (/^f[cd][0-9a-f]{2}:/.test(lower)) return true; // fc00::/7 unique-local
    if (/^fe[89ab][0-9a-f]{2}:/.test(lower)) return true; // fe80::/10 link-local
    return false;
  }
  if (isIP(ip) !== 4) return true; // unknown family → fail closed
  const [a, b] = ip.split(".").map(Number);
  if (a === 0 || a === 10 || a === 127 || a >= 224) return true; // loopback/private/reserved
  if (a === 169 && b === 254) return true; // link-local (cloud metadata)
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
  return false;
}

/**
 * Synchronous SSRF guard for USER-REGISTERED webhook endpoint URLs (create +
 * update). Webhook URLs are stored and later dereferenced by the SERVER
 * (emitWebhooks/testWebhook), so a registered `http://169.254.169.254/…` or
 * `http://localhost:8080/admin` would let any ADMIN-privileged user pivot into
 * the internal network from the delivery path.
 *
 * Unlike `fetchPublicPage` (which re-validates every resolved hop at fetch
 * time), this is a hostname-RANGE check only: it rejects non-HTTP(S) schemes,
 * localhost/`.local`/`metadata.*` hostnames and private/loopback/link-local/
 * CGNAT/metadata IP literals (incl. IPv4-mapped IPv6). Full DNS resolution at
 * registration is deliberately optional (DNS is mutable — the durable defense
 * stays the per-hop fetch check); this baseline is the required synchronous
 * gate both webhook routes call before persisting a URL.
 */
export function assertSafeWebhookUrl(rawUrl: string): void {
  let u: URL;
  try {
    u = new URL(rawUrl);
  } catch {
    throw new HttpError(API_ERROR_CODES.VALIDATION, "عنوان الويب هوك غير صالح", 400);
  }
  if (!/^https?:$/.test(u.protocol)) {
    throw new HttpError(API_ERROR_CODES.VALIDATION, "روابط الويب هوك يجب أن تستخدم HTTP أو HTTPS فقط", 400);
  }
  const host = u.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (
    BLOCKED_HOST_PATTERNS.some((p) => p.test(host)) ||
    (isIP(host) === 4 || isIP(host) === 6 ? isPrivateIp(host) : false)
  ) {
    throw new HttpError(
      API_ERROR_CODES.VALIDATION,
      "روابط الويب هوك يجب أن تشير إلى نطاق عام — العناوين الداخلية أو المحلية غير مسموحة",
      400,
    );
  }
}

/**
 * Validate a hop BEFORE fetching it: WHATWG URL normalization already turns
 * shorthand/decimal/octal IPv4 literals into dotted quads, so an isIP check
 * catches every literal form; hostnames are resolved and every resolved
 * address must be public.
 */
export async function assertPublicHop(u: URL): Promise<void> {
  if (BLOCKED_HOST_PATTERNS.some((p) => p.test(u.hostname))) throw new Error("BLOCKED_HOST");
  const host = u.hostname.replace(/^\[|\]$/g, "");
  if (isIP(host)) {
    if (isPrivateIp(host)) throw new Error("BLOCKED_HOST");
    return;
  }
  let addrs;
  try {
    addrs = await lookup(host, { all: true });
  } catch {
    throw new Error("DNS_FAILED");
  }
  if (addrs.length === 0 || addrs.some((a) => isPrivateIp(a.address))) throw new Error("BLOCKED_HOST");
}

/**
 * Audit r2 (SEC-1): shared SSRF-guarded outbound fetch for ALL server-side
 * dereferences of stored/configurable URLs — webhook deliver/test and agent
 * custom actions, in addition to the knowledge crawler below. Registration
 * (`assertSafeWebhookUrl`) is a hostname-RANGE gate only; DNS is mutable, so
 * the durable defense is here: every hop is resolved and checked, and
 * redirects are followed manually so a public host cannot 302 into
 * 169.254.169.254 / 127.0.0.1 / internal names mid-delivery.
 *
 * Returns the final non-redirect Response (or the redirect response when no
 * location header is present). Throws on blocked/DNS-invalid hops — callers
 * treat any throw as a transport failure (status 0), which drives the
 * existing failCount/auto-quarantine bookkeeping unchanged.
 */
export async function guardedPublicFetch(
  rawUrl: string,
  init: { method: string; headers?: Record<string, string>; body?: string; signal?: AbortSignal; maxHops?: number },
): Promise<Response> {
  let first: URL;
  try {
    first = new URL(rawUrl);
  } catch {
    throw new Error("INVALID_URL");
  }
  if (!/^https?:$/.test(first.protocol)) throw new Error("INVALID_URL");
  const maxHops = init.maxHops ?? 4;
  let current = first.toString();
  let hopOrigin = first.origin;
  for (let hop = 0; ; hop++) {
    const u = new URL(current);
    if (!/^https?:$/.test(u.protocol)) throw new Error("INVALID_URL");
    await assertPublicHop(u);
    if (hop >= maxHops) throw new Error("TOO_MANY_REDIRECTS");
    // R3 (SEC-1): a CROSS-ORIGIN redirect hop must not re-send the caller's
    // sensitive headers (webhook HMAC signature, custom-action Authorization)
    // to the new origin — unlike a browser, this manual loop re-attaches
    // init.headers verbatim on every hop. Re-send only what the body needs
    // the destination to parse. Same-origin hops keep the caller's headers.
    const headers =
      u.origin === hopOrigin
        ? init.headers
        : init.body != null && init.headers
          ? Object.fromEntries(Object.entries(init.headers).filter(([k]) => k.toLowerCase() === "content-type"))
          : undefined;
    hopOrigin = u.origin;
    const res = await fetch(current, {
      method: init.method,
      headers,
      body: init.body,
      signal: init.signal,
      redirect: "manual",
    });
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get("location");
      if (!loc) return res;
      current = new URL(loc, current).toString();
      continue;
    }
    return res;
  }
}
