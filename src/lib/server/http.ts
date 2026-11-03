import { NextRequest } from "next/server";
import { headers } from "next/headers";
import { ZodError, ZodType } from "zod";
import { API_ERROR_CODES } from "@/lib/types";

/**
 * CSRF proof for cookie-authenticated mutating routes. The session cookie is
 * `SameSite=None; Secure` by design (embedded iframe support), so cross-site
 * requests DO carry it — `parseBody`'s JSON-only gate covers body-taking
 * routes, but bodyless POSTs (publish, takeover, logout, …) had no defense.
 *
 * Proof chain (browser-controlled headers only):
 *  1. `Sec-Fetch-Site` — same-origin/same-site pass; any other value fails.
 *  2. `Origin` — must match the request host (gateway-aware via
 *     x-forwarded-host). Missing both headers ⇒ non-browser client (curl,
 *     tests) — allowed; bearer-token clients are CSRF-immune anyway.
 *
 * Scope: called from requireAuth/requireUser only — public widget routes
 * (cross-site by contract) never go through the guard.
 */
export async function assertSameOrigin(): Promise<void> {
  const h = await headers();
  const fetchSite = h.get("sec-fetch-site");
  if (fetchSite) {
    if (fetchSite === "same-origin" || fetchSite === "same-site" || fetchSite === "none") return;
    throw new HttpError(API_ERROR_CODES.FORBIDDEN, "Cross-site request blocked", 403);
  }
  const origin = h.get("origin");
  if (!origin) return; // non-browser client
  const host = h.get("x-forwarded-host") ?? h.get("host");
  try {
    if (host && new URL(origin).host === host) return;
  } catch {
    /* malformed origin — fall through to rejection */
  }
  throw new HttpError(API_ERROR_CODES.FORBIDDEN, "Cross-site request blocked", 403);
}

export function jsonOk<T>(data: T, init?: ResponseInit) {
  return Response.json(data as object, init);
}

export function jsonError(code: string, message: string, status: number, details?: unknown) {
  return Response.json({ code, message, details }, { status });
}

export class HttpError extends Error {
  constructor(
    public code: string,
    message: string,
    public status: number = 400,
    public details?: unknown,
  ) {
    super(message);
  }
}

/**
 * Reads the request body with a hard byte cap enforced DURING streaming.
 * The content-length header gate alone is bypassable via chunked transfer
 * encoding (no content-length header) — this bounds the actual bytes read.
 */
async function readBoundedText(req: NextRequest, maxBytes: number): Promise<string> {
  const reader = req.body?.getReader();
  if (!reader) return "";
  const decoder = new TextDecoder();
  let received = 0;
  let out = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    received += value.byteLength;
    if (received > maxBytes) {
      try {
        await reader.cancel();
      } catch {
        /* stream already gone */
      }
      throw new HttpError(API_ERROR_CODES.VALIDATION, "Payload too large", 413);
    }
    out += decoder.decode(value, { stream: true });
  }
  out += decoder.decode();
  return out;
}

export async function parseBody<T>(req: NextRequest, schema: ZodType<T>): Promise<T> {
  // CSRF hardening: text/plain (or missing) content types are rejected so a
  // cross-site "simple request" can never reach the JSON parser.
  if (!req.headers.get("content-type")?.includes("application/json")) {
    throw new HttpError(API_ERROR_CODES.VALIDATION, "Unsupported Media Type", 415);
  }
  // Memory-DoS guard: reject oversized bodies BEFORE buffering them. The
  // largest legitimate payload is a 4 000-char playground message — 1 MB is a
  // generous ceiling that still blocks multi-GB unauthenticated uploads.
  // Requests without a content-length header (chunked encoding) fall back to
  // the bounded reader so the cap holds on the actual bytes.
  const MAX_JSON_BYTES = 1024 * 1024;
  const lengthHeader = req.headers.get("content-length");
  let raw: unknown;
  try {
    if (lengthHeader !== null && lengthHeader !== "") {
      if (Number(lengthHeader) > MAX_JSON_BYTES) {
        throw new HttpError(API_ERROR_CODES.VALIDATION, "Payload too large", 413);
      }
      raw = await req.json();
    } else {
      const text = await readBoundedText(req, MAX_JSON_BYTES);
      raw = text ? JSON.parse(text) : {};
    }
  } catch (e) {
    if (e instanceof HttpError) throw e;
    throw new HttpError(API_ERROR_CODES.VALIDATION, "Invalid JSON body", 400);
  }
  try {
    return schema.parse(raw);
  } catch (e) {
    if (e instanceof ZodError) {
      throw new HttpError(API_ERROR_CODES.VALIDATION, "Validation failed", 400, e.issues);
    }
    throw e;
  }
}

export function handleApiError(err: unknown) {
  if (err instanceof HttpError) {
    return jsonError(err.code, err.message, err.status, err.details);
  }
  console.error("[api] unhandled", err);
  return jsonError(API_ERROR_CODES.INTERNAL, "حدث خطأ داخلي — حاول مجددًا", 500);
}
