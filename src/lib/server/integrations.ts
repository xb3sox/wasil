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
 * Signs and delivers an org event to every matching active webhook endpoint.
 * Fire-and-forget: a slow/failed receiver must never block the business
 * action that triggered it. Consecutive failures auto-deactivate an endpoint
 * at WEBHOOK_MAX_FAILS so dead URLs stop accumulating delivery cost.
 */
export function emitWebhooks(orgId: string, event: string, data: Record<string, unknown>): void {
  void (async () => {
    try {
      const endpoints = await db.webhookEndpoint.findMany({
        where: { orgId, active: true },
      });
      const matching = endpoints.filter((e) => {
        try {
          return (JSON.parse(e.events) as string[]).includes(event);
        } catch {
          return false;
        }
      });
      await Promise.all(matching.map((endpoint) => deliver(orgId, endpoint, event, data)));
    } catch (err) {
      logError("[webhooks] emit failed", { err });
    }
  })();
}

async function deliver(
  orgId: string,
  endpoint: { id: string; url: string; secret: string; failCount: number },
  event: string,
  data: Record<string, unknown>,
): Promise<void> {
  const body = JSON.stringify({
    event,
    id: randomBytes(12).toString("hex"),
    createdAt: new Date().toISOString(),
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
    // delivery when customers asked why integrations stopped. emitWebhooks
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
