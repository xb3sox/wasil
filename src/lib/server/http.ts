import { NextRequest } from "next/server";
import { headers } from "next/headers";
import { ZodError, ZodType } from "zod";
import { API_ERROR_CODES } from "@/lib/types";
import {
  acceptRequestId,
  logDebug,
  logError,
  logInfo,
  logWarn,
  newRequestId,
} from "./logger";

/**
 * Request-id plumbing (ISSUE-018, middleware-less).
 *
 * `resolveRequestId` = sanitized inbound `x-request-id` when present, else a
 * generated UUID. Every funnel below calls it, so the logged id and the
 * echoed `x-request-id` response header are the same value for a given
 * response. Always safe outside a request scope (headers() throws there —
 * background tasks, bare unit tests → generated UUID).
 *
 * When ISSUE-009's middleware lands, it should generate/forward the id as a
 * REQUEST header; these funnels pick it up with zero further changes.
 * Whole-request context (route, durationMs) is deferred to that middleware —
 * an ALS guard-level init cannot cover the handler body (enterWith inside a
 * callee does not propagate to the caller's continuation).
 */
async function resolveRequestId(): Promise<string> {
  try {
    return acceptRequestId((await headers()).get("x-request-id"));
  } catch {
    return newRequestId();
  }
}

function withHeader(init: ResponseInit | undefined, requestId: string): ResponseInit {
  const h = new Headers(init?.headers);
  h.set("x-request-id", requestId);
  return { ...init, headers: h };
}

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

/**
 * Success funnel — every guarded + most public responses flow through here,
 * so echoing `x-request-id` here covers ~all API responses (SSE streams build
 * raw `Response`s and are the documented exception). Emits ONE access line
 * per response: debug in dev (keeps dev.log greppable without volume), info
 * in production (OBS-3 — the default prod level is `info`, so debug-level
 * lines made prod requests invisible). Route/durationMs context still needs
 * ISSUE-009 middleware.
 */
export async function jsonOk<T>(data: T, init?: ResponseInit): Promise<Response> {
  const requestId = await resolveRequestId();
  const fields = { requestId, status: init?.status ?? 200 };
  if (process.env.NODE_ENV === "production") logInfo("api ok", fields);
  else logDebug("api ok", fields);
  return Response.json(data as object, withHeader(init, requestId));
}

export async function jsonError(
  code: string,
  message: string,
  status: number,
  details?: unknown,
  requestId?: string,
): Promise<Response> {
  const rid = requestId ?? (await resolveRequestId());
  return Response.json({ code, message, details }, withHeader({ status }, rid));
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

/**
 * Error funnel — resolves the request id ONCE (so the logged id and the
 * echoed `x-request-id` header can never diverge), logs via the structured
 * logger (warn for client errors, error + stack for 5xx), and injects
 * `requestId` into the 500 response body so a user-reported failure maps to
 * `grep '"requestId":"…"' dev.log`. 4xx `details` shape is untouched (tests
 * pin zod issue arrays); only 5xx bodies gain the id.
 */
export async function handleApiError(err: unknown): Promise<Response> {
  const requestId = await resolveRequestId();
  if (err instanceof HttpError) {
    if (err.status >= 500) {
      logError("[api] handler error", { code: err.code, status: err.status, requestId, err });
    } else {
      logWarn("[api] handler error", { code: err.code, status: err.status, requestId });
    }
    const details = err.status >= 500 ? injectRequestId(err.details, requestId) : err.details;
    return jsonError(err.code, err.message, err.status, details, requestId);
  }
  logError("[api] unhandled", { requestId, err });
  return jsonError(API_ERROR_CODES.INTERNAL, "حدث خطأ داخلي — حاول مجددًا", 500, { requestId }, requestId);
}

function injectRequestId(details: unknown, requestId: string): unknown {
  if (details === undefined || details === null) return { requestId };
  if (typeof details === "object" && !Array.isArray(details)) {
    return { ...(details as object), requestId };
  }
  return { details, requestId };
}
