import "server-only";
import { createHash, createHmac, randomBytes } from "node:crypto";
import { db } from "@/lib/db";
import { HttpError } from "./http";
import { parseJson } from "./json";
import { decryptField } from "./crypto";
import { API_ERROR_CODES, type NotificationType, type WebhookEvent } from "@/lib/types";
import { logError, logWarn } from "./logger";
import { guardedPublicFetch } from "./ingest";

// ───────────────────────── Public API keys ─────────────────────────

export function newApiKeySecret(): { raw: string; hash: string; prefix: string } {
  const raw = `wasil_${randomBytes(24).toString("hex")}`;
  return { raw, hash: hashApiKey(raw), prefix: raw.slice(0, 11) };
}

export function hashApiKey(raw: string): string {
  return createHash("sha256").update(raw).digest("hex");
}

/**
 * Resolves `Authorization: Bearer wasil_…` to a live API key + its org.
 * Throws 401/403 with the standard error contract. Bumps lastUsedAt lazily
 * (at most once per minute per key) to avoid a write on every call.
 *
 * `requiredScope` enforces the key's scope list (e.g. "messages:send" for
 * POST /api/v1/messages). Keys created with an EMPTY/legacy scope array are
 * allowed everywhere (back-compat — scopes were introduced after launch);
 * once a key declares scopes, a missing scope is a 403.
 */
export async function requireApiKey(
  req: Request,
  requiredScope?: string,
): Promise<{ orgId: string; keyId: string }> {
  const auth = req.headers.get("authorization") ?? "";
  if (!auth.toLowerCase().startsWith("bearer wasil_")) {
    throw new HttpError(API_ERROR_CODES.UNAUTHORIZED, "مفتاح API مفقود أو غير صالح", 401);
  }
  const raw = auth.slice(7).trim();
  if (!raw || raw.includes(" ")) {
    throw new HttpError(API_ERROR_CODES.UNAUTHORIZED, "مفتاح API مفقود أو غير صالح", 401);
  }
  const key = await db.apiKey.findUnique({
    where: { keyHash: hashApiKey(raw) },
    include: { org: { select: { suspendedAt: true } } },
  });
  if (!key || key.revokedAt) {
    throw new HttpError(API_ERROR_CODES.UNAUTHORIZED, "مفتاح API غير موجود أو ملغى", 401);
  }
  // R3 (SEC-4): mirror requireAuth's platform-suspension gate — API keys die
  // with the org's dashboard access. (The engine's own suspension re-check
  // stays as defense-in-depth; requireApiKey is the shared gate for any
  // FUTURE key-scoped route, which must not bypass suspension.)
  if (key.org.suspendedAt) {
    throw new HttpError(API_ERROR_CODES.FORBIDDEN, "هذه المساحة معلّقة من إدارة المنصة — تواصل مع الدعم", 403);
  }
  if (requiredScope) {
    const scopes = parseJson<string[]>(key.scopes, []);
    // Legacy/empty scope list = unrestricted (back-compat). Declared scopes
    // must include the required one — fail closed.
    if (scopes.length > 0 && !scopes.includes(requiredScope)) {
      throw new HttpError(API_ERROR_CODES.FORBIDDEN, "مفتاح API لا يملك صلاحية `" + requiredScope + "`", 403);
    }
  }
  if (!key.lastUsedAt || Date.now() - key.lastUsedAt.getTime() > 60_000) {
    await db.apiKey.update({ where: { id: key.id }, data: { lastUsedAt: new Date() } }).catch(() => {});
  }
  return { orgId: key.orgId, keyId: key.id };
}

// ───────────────────────── Outgoing webhooks ─────────────────────────

const WEBHOOK_TIMEOUT_MS = 5_000;
const WEBHOOK_MAX_FAILS = 20;

export interface WebhookPayload {
  event: WebhookEvent | string;
  orgId: string;
  data: Record<string, unknown>;
}

/**
 * Enqueues an org event for delivery — ISSUE-126 (D38) transactional outbox.
 *
 * The event is PERSISTED FIRST (OutboxEvent row) and delivered by the
 * worker's dispatcher (outbox.ts): a crash between the business commit and
 * delivery can no longer silently drop the event, and failed dispatches
 * retry with backoff. The pre-126 implementation was fire-and-forget HTTP
 * with zero retries — any crash, timeout or deploy killed the event.
 *
 * Still fire-and-forget for callers (returns void, insert is logged on
 * failure): the loss window is now one LOCAL indexed insert, not an HTTP
 * round-trip. Same-transaction writes are available to callers that hold a
 * tx by inserting the row directly (documented in D38 as the follow-up for
 * the chat-engine call sites).
 */
export function emitWebhooks(orgId: string, event: string, data: Record<string, unknown>): void {
  // nextAttemptAt is passed EXPLICITLY (not left to the schema default): the
  // Prisma-engine-evaluated default and a later query timestamp can collide
  // at the same millisecond boundary, which the dispatcher's lte scan then
  // misses. A JS-side Date is unambiguous, and the worker always runs ≥50ms
  // behind the insert (poke debounce) anyway.
  void db.outboxEvent
    .create({
      data: { orgId, event, payload: JSON.stringify(data), nextAttemptAt: new Date() },
    })
    .catch((err) => logError("[outbox] enqueue failed", { err }));
}

/** Endpoint shape deliverToEndpoint needs (subset of WebhookEndpoint). */
export interface WebhookTarget {
  id: string;
  url: string;
  secret: string;
  failCount: number;
}

/**
 * One signed delivery to one endpoint + failCount bookkeeping. Exported for
 * the outbox dispatcher (jobs/outbox path) — same signing-time decryption,
 * SSRF-guarded fetch, auto-quarantine and OBS-5 warn semantics as the
 * pre-126 fire-and-forget path, byte-for-byte.
 *
 * `deliveryId` is the OutboxEvent row id on dispatched events (stable
 * across retry passes so receivers can dedupe) and a fresh random id for
 * manual test pings.
 */
export async function deliverToEndpoint(
  orgId: string,
  endpoint: WebhookTarget,
  event: string,
  data: Record<string, unknown>,
  deliveryId: string,
  eventCreatedAt: Date,
): Promise<number> {
  const body = JSON.stringify({
    event,
    id: deliveryId,
    createdAt: eventCreatedAt.toISOString(),
    data,
  });
  // Secret is encrypted at rest — decrypt ONLY here, in-memory, at signing
  // time (legacy plaintext rows pass through unchanged).
  const signature = createHmac("sha256", decryptField(endpoint.secret)).update(body).digest("hex");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), WEBHOOK_TIMEOUT_MS);
  let status = 0;
  try {
    // Audit r2 (SEC-1): delivery-time SSRF defense — per-hop host re-validation
    // + manual redirect following (see ingest.guardedPublicFetch). DNS flips
    // and 302 pivots to internal hosts fail here as transport errors →
    // status 0 → failCount bookkeeping / auto-quarantine as before.
    const res = await guardedPublicFetch(endpoint.url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-wasil-event": event,
        "x-wasil-signature": `sha256=${signature}`,
      },
      body,
      signal: controller.signal,
    });
    status = res.status;
  } catch {
    status = 0; // network error / timeout / blocked internal hop
  } finally {
    clearTimeout(timer);
  }
  try {
    const failed = status < 200 || status >= 300;
    const failCount = failed ? endpoint.failCount + 1 : 0;
    await db.webhookEndpoint.update({
      where: { id: endpoint.id },
      data: {
        lastStatus: status,
        lastDeliveryAt: new Date(),
        failCount,
        // Auto-quarantine persistently dead endpoints (unless it was a 4xx
        // misconfiguration — keep those visible and retryable too).
        active: failCount < WEBHOOK_MAX_FAILS,
      },
    });
    // OBS-5 (audit): auto-quarantine was silent — ops only noticed dead
    // delivery when customers asked why integrations stopped. dispatch
    // selects ACTIVE endpoints only, so this fires exactly once per endpoint
    // at the crossing (WEBHOOK_MAX_FAILS) delivery.
    if (failCount >= WEBHOOK_MAX_FAILS) {
      logWarn("[webhooks] endpoint auto-deactivated after consecutive failures", {
        orgId,
        endpointId: endpoint.id,
        failCount,
        lastStatus: status,
      });
    }
  } catch {
    /* best-effort bookkeeping */
  }
  return status;
}

// ───────────────────────── In-app notifications ─────────────────────────

export function createNotifications(
  orgId: string,
  items: Array<{ type: NotificationType; title: string; body?: string; resourceRef?: string }>,
): void {
  if (!items.length) return;
  void db.notification
    .createMany({ data: items.map((i) => ({ ...i, orgId })) })
    .catch((err) => logError("[notifications] create failed", { err }));
}

/** Delivers a one-off `ping` event to an endpoint and returns the HTTP status (0 = transport failure). */
export async function testWebhook(orgId: string, endpointId: string): Promise<number> {
  const endpoint = await db.webhookEndpoint.findFirst({ where: { id: endpointId, orgId } });
  if (!endpoint) throw new HttpError(API_ERROR_CODES.NOT_FOUND, "الويب هوك غير موجود", 404);
  const body = JSON.stringify({
    event: "ping",
    id: randomBytes(12).toString("hex"),
    createdAt: new Date().toISOString(),
    data: { message: "هذا حدث اختباري من واصل AI" },
  });
  // Same signing-time decryption as deliver() — secret is stored encrypted.
  const signature = createHmac("sha256", decryptField(endpoint.secret)).update(body).digest("hex");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), WEBHOOK_TIMEOUT_MS);
  let status = 0;
  try {
    // Audit r2 (SEC-1): same per-hop guarded fetch as deliver() — the test
    // endpoint used to be a same-host/port oracle for internal services.
    const res = await guardedPublicFetch(endpoint.url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-wasil-event": "ping",
        "x-wasil-signature": `sha256=${signature}`,
      },
      body,
      signal: controller.signal,
    });
    status = res.status;
  } catch {
    status = 0;
  } finally {
    clearTimeout(timer);
  }
  const failed = status < 200 || status >= 300;
  await db.webhookEndpoint
    .update({
      where: { id: endpoint.id },
      data: {
        lastStatus: status,
        lastDeliveryAt: new Date(),
        failCount: failed ? endpoint.failCount + 1 : 0,
        active: endpoint.failCount + (failed ? 1 : 0) < WEBHOOK_MAX_FAILS,
      },
    })
    .catch(() => {});
  return status;
}
