/**
 * Structured JSON-lines logger (ISSUE-018) — dependency-free, ~no config.
 *
 * Design constraints (issue): no pino/stdlib; bun & Node both run it; one
 * JSON object per line (JSON.stringify newline-escapes stacks, satisfying the
 * "no multi-line stack traces" rule); level gate via LOG_LEVEL (default
 * `debug` in development, `info` in production); PII redaction happens HERE,
 * at the emitter — adding a call site must never require remembering to
 * redact.
 *
 * Request correlation: http.ts funnels resolve `x-request-id` (accept a
 * sanitized inbound header, else generate a UUID), echo it on every response,
 * and pass it explicitly on their own log lines. An AsyncLocalStorage variant
 * was evaluated and dropped: `enterWith` inside a callee does not propagate
 * to the caller's continuation, so a guard-level init cannot cover the route
 * handler body — only ISSUE-009's middleware can provide whole-request
 * context (route + durationMs); its id propagation lands in these funnels
 * via the inbound header with zero further changes here.
 *
 * Runtime: Node & Edge-safe (globalThis.crypto, process.env). Importing
 * `node:async_hooks` is deliberately avoided so instrumentation.ts / any
 * future Edge code can use it without runtime guards.
 *
 * Line shape: `{ ts, level, msg, requestId?, …fields }` — requestId on
 * funnel-emitted lines; other call sites get it for free once ISSUE-009
 * starts stamping a context.
 */

export type LogLevel = "debug" | "info" | "warn" | "error";

const LEVELS: Record<LogLevel, number> = { debug: 10, info: 20, warn: 30, error: 40 };

const configuredLevel: number = (() => {
  const raw = process.env.LOG_LEVEL?.trim().toLowerCase();
  if (raw && raw in LEVELS) return LEVELS[raw as LogLevel];
  // Dev wants request-correlated access lines; production stays quiet by
  // default (warn+error) — set LOG_LEVEL=debug there for access logs too.
  return process.env.NODE_ENV === "production" ? LEVELS.info : LEVELS.debug;
})();

export function newRequestId(): string {
  // globalThis.crypto exists in Node ≥19 and the Edge runtime alike.
  return globalThis.crypto.randomUUID();
}

/** Inbound ids are capped (64 chars) and sanitized to this charset. */
const REQUEST_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

/** Sanitize an inbound `x-request-id`; generate a UUID when absent/invalid. */
export function acceptRequestId(raw: string | null | undefined): string {
  const trimmed = raw?.trim();
  if (trimmed && REQUEST_ID_RE.test(trimmed)) return trimmed;
  return newRequestId();
}

// ---------------------------------------------------------------------------
// Redaction (central — emitter-side, per ISSUE-018 requirement 5)
// ---------------------------------------------------------------------------

const REDACT_KEY_RE = /pass(word|wd)?|secret|token|authorization|api[-_]?key|cookie|credential/i;
const BEARER_RE = /Bearer\s+[\w.~+/=-]+/gi;
const EMAIL_RE = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
// Phone PII — layered patterns, most-specific first. Sequential replace means
// an earlier match consumes the span, so a Saudi number is never double-masked
// by the broader international/generic patterns that follow.
const PHONE_RES = [
  /(?:\+?966|0)5\d{8}\b/g, // Saudi mobile: +9665XXXXXXXX / 05XXXXXXXX / 9665XXXXXXXX
  /\+\d{8,15}\b/g, // E.164 international: +<8–15 digits>
  /\b0\d{9}\b/g, // generic leading-zero national number: 0XXXXXXXXX
];

function redactText(s: string): string {
  let out = s.replace(BEARER_RE, "[redacted:token]").replace(EMAIL_RE, "[redacted:email]");
  for (const re of PHONE_RES) out = out.replace(re, "[redacted:phone]");
  return out;
}

const MAX_DEPTH = 6;
const MAX_ARRAY = 50;

/** Deep-normalize + redact arbitrary fields into JSON-safe values. */
function sanitize(value: unknown, depth: number, seen: WeakSet<object>): unknown {
  if (value === null || typeof value === "number" || typeof value === "boolean") return value;
  if (typeof value === "string") return redactText(value);
  if (typeof value === "bigint") return String(value);
  if (typeof value === "function" || typeof value === "symbol") return "[unserializable]";
  if (depth >= MAX_DEPTH) return "[depth-limit]";
  if (typeof value !== "object") return String(value); // undefined & friends
  if (seen.has(value)) return "[circular]";
  seen.add(value);

  if (value instanceof Error) {
    const err = value as Error & { code?: unknown; status?: unknown };
    const out: Record<string, unknown> = {
      name: err.name,
      message: redactText(err.message),
      stack: err.stack ? redactText(err.stack) : undefined,
    };
    // HttpError-shaped errors keep code/status without importing http.ts
    // (which imports this module — a cycle would break vitest hoisting).
    if ("code" in err) out.code = err.code;
    if ("status" in err) out.status = err.status;
    return out;
  }
  if (Array.isArray(value)) {
    return value.slice(0, MAX_ARRAY).map((item) => sanitize(item, depth + 1, seen));
  }
  const out: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
    out[key] = REDACT_KEY_RE.test(key) ? "[redacted]" : sanitize(val, depth + 1, seen);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Emit
// ---------------------------------------------------------------------------

function emit(level: LogLevel, msg: string, fields?: Record<string, unknown>): void {
  if (LEVELS[level] < configuredLevel) return;
  const base: Record<string, unknown> = {
    ts: new Date().toISOString(),
    level,
    msg: redactText(msg),
  };
  if (fields) Object.assign(base, sanitize(fields, 0, new WeakSet()) as Record<string, unknown>);
  let line: string;
  try {
    line = JSON.stringify(base);
  } catch {
    line = JSON.stringify({ ts: base.ts, level, msg: "[logger] field serialization failed" });
  }
  // stdout for debug/info, stderr for warn/error — `bun run dev` tees both
  // (2>&1 | tee dev.log), keeping the D18b forensics workflow intact.
  // eslint-disable-next-line no-console -- the logger IS the console emitter
  if (level === "error") console.error(line);
  // eslint-disable-next-line no-console -- the logger IS the console emitter
  else if (level === "warn") console.warn(line);
  // eslint-disable-next-line no-console -- the logger IS the console emitter
  else console.log(line);
}

export function logDebug(msg: string, fields?: Record<string, unknown>): void {
  emit("debug", msg, fields);
}

export function logInfo(msg: string, fields?: Record<string, unknown>): void {
  emit("info", msg, fields);
}

export function logWarn(msg: string, fields?: Record<string, unknown>): void {
  emit("warn", msg, fields);
}

export function logError(msg: string, fields?: Record<string, unknown>): void {
  emit("error", msg, fields);
}
