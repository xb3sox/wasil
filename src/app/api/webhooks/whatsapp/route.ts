import { NextRequest, after } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { jsonError } from "@/lib/server/http";
import { sha256Field, decryptField } from "@/lib/server/crypto";
import { runChatTurn, resolveWhatsAppConversation } from "@/lib/server/chat-engine";
import { rateLimit, clientIp } from "@/lib/server/ratelimit";
import { WHATSAPP_APP_SECRET } from "@/lib/server/config";
import { logError, logWarn } from "@/lib/server/logger";
import { isStaleWaTimestamp, markReplaySeen } from "@/lib/server/webhook-replay";

/**
 * WhatsApp Cloud API webhook (spec §11).
 *
 * GET  = Meta verification handshake (hub.mode/hub.verify_token/hub.challenge).
 * POST = signed event ingestion with idempotency (providerMessageId unique check)
 * plus replay tolerance (ISSUE-012): stale timestamp envelopes are acked but
 * not acted on, and a seen-id cache absorbs redelivery bursts inside the
 * tolerance window — webhook-replay.ts.
 *
 * LIVE STATUS: signature validation uses WHATSAPP_APP_SECRET; POSTs without it
 * are refused with 503 (WEBHOOK_NOT_CONFIGURED) — unsigned ingestion is never
 * accepted. Real Cloud API credentials remain an external blocker.
 */

export async function GET(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams;
    const mode = sp.get("hub.mode");
    const token = sp.get("hub.verify_token");
    const challenge = sp.get("hub.challenge");
    // Public endpoint — bound unauthenticated hammering (each attempt used to
    // scan connection rows).
    const rl = rateLimit(`wa-verify:${clientIp(req)}`, 30, 60_000);
    if (rl.ok && mode === "subscribe" && token) {
      // verifyToken is encrypted at rest; lookups go through its SHA-256
      // (verifyTokenHash, indexed) — a hash cannot leak the secret and the
      // indexed equality match stays a single-row lookup.
      const match = await db.channelConnection.findFirst({
        where: { channelType: "WHATSAPP", verifyTokenHash: sha256Field(token), status: { in: ["CONNECTED", "PENDING"] } },
        select: { id: true },
      });
      if (match) {
        return new Response(challenge ?? "", { status: 200 });
      }
      // Legacy migration safety: rows written before the hash column existed
      // have verifyTokenHash = null. Compare their stored token (plaintext
      // passthrough or decryptField for already-encrypted values) against the
      // presented token. No write here — those rows are re-stored (encrypted +
      // hashed) opportunistically by the connect write path on next reconnect.
      const legacy = await db.channelConnection.findMany({
        where: { channelType: "WHATSAPP", verifyTokenHash: null, verifyToken: { not: null }, status: { in: ["CONNECTED", "PENDING"] } },
        select: { id: true, verifyToken: true },
      });
      for (const row of legacy) {
        // Audit r5 (R5A-4): constant-time compare — digest both sides and run
        // timingSafeEqual, matching the codebase's hardening pattern (login,
        // cron secret, HMAC); plain === leaked comparison timing on this
        // pre-migration path.
        if (
          row.verifyToken &&
          timingSafeEqual(Buffer.from(sha256Field(decryptField(row.verifyToken))), Buffer.from(sha256Field(token)))
        ) {
          return new Response(challenge ?? "", { status: 200 });
        }
      }
    }
    return new Response("Forbidden", { status: 403 });
  } catch (e) {
    logError("[wa-webhook] verify handshake failed", { err: e });
    return new Response("Forbidden", { status: 403 });
  }
}

interface WaPayload {
  entry?: {
    changes?: {
      value?: {
        messages?: { from: string; id: string; timestamp?: string; text?: { body?: string }; type?: string }[];
        contacts?: { profile?: { name?: string }; wa_id: string }[];
        metadata?: { phone_number_id?: string };
      };
    }[];
  }[];
}

export async function POST(req: NextRequest) {
  // AI turn drains are DEFERRED until after the 200 response is sent (see
  // `after` below): Meta requires a fast ack and retries non-200s with
  // backoff, so the up-to-60s generation must never delay the response.
  // Redeliveries while a drain is still queued are absorbed by the
  // providerMessageId unique constraint (the losing insert P2002s and is
  // skipped), so deferral stays idempotent. Registered BEFORE any work so the
  // queued turns also drain on the error exit path.
  const deferredTurns: Array<() => Promise<void>> = [];
  after(async () => {
    // Sequential (not Promise.all) so multi-message payloads keep their chat
    // order inside the conversation.
    for (const drain of deferredTurns) {
      await drain();
    }
  });

  try {
    // NOTE: no global IP-keyed rate limit here — every tenant's deliveries
    // arrive from Meta's shared egress pool, so one IP bucket throttled the
    // whole platform's legitimate inbound traffic cross-tenant. All traffic
    // past the HMAC gate below is signature-verified Meta traffic; per-
    // connection limits inside the loop bound each tenant individually.

    // Signature verification (X-Hub-Signature-256) when app secret configured.
    // Without the secret the webhook cannot be authenticated at all — refuse
    // ingestion (503) instead of blindly accepting unsigned payloads.
    const secret = WHATSAPP_APP_SECRET; // F-21: via config layer (schema-validated), not raw process.env
    if (!secret) {
      return jsonError("WEBHOOK_NOT_CONFIGURED", "قناة واتساب غير مهيأة — أضف WHATSAPP_APP_SECRET", 503);
    }
    let body: WaPayload;
    const signature = req.headers.get("x-hub-signature-256");
    if (!signature) return new Response("Unauthorized", { status: 401 });
    // Memory-DoS guard: Meta payloads are small JSON — refuse oversized bodies
    // before buffering them for the HMAC check.
    const contentLength = Number(req.headers.get("content-length") ?? "0");
    if (contentLength > 1024 * 1024) return new Response("Payload too large", { status: 413 });
    const { createHmac, timingSafeEqual } = await import("node:crypto");
    const raw = await req.text();
    const expected = "sha256=" + createHmac("sha256", secret).update(raw).digest("hex");
    // Constant-time comparison — same class of hardening as password verify.
    const a = Buffer.from(signature, "utf8");
    const b = Buffer.from(expected, "utf8");
    if (a.length !== b.length || !timingSafeEqual(a, b)) return new Response("Unauthorized", { status: 401 });
    body = JSON.parse(raw) as WaPayload;

    for (const entry of body.entry ?? []) {
      for (const change of entry.changes ?? []) {
        const value = change.value;
        for (const msg of value?.messages ?? []) {
          // Per-message isolation: from the pre-processing lookups to the turn
          // enqueue, any failure (malformed entry, missing fields, P2002 retry
          // race) must skip THIS message only — previously one bad message
          // aborted every later entry/change/messages item in the payload.
          try {
            if (!msg.from || !msg.id) continue; // malformed — skip explicitly
            // ISSUE-012: stale envelope — Meta held it past the redelivery
            // window. Ack (200) but don't act; absent/garbage timestamps fall
            // through to the cache + providerMessageId backstops.
            if (isStaleWaTimestamp(msg.timestamp)) continue;
            if (msg.type !== "text" || !msg.text?.body) continue;
            // Idempotency: skip already-processed provider message ids
            const dupe = await db.message.findFirst({ where: { providerMessageId: msg.id } });
            if (dupe) continue;

            const phone = msg.from.startsWith("+") ? msg.from : `+${msg.from}`;
            // Tenant resolution: direct indexed match on the promoted
            // phoneNumberId column. A payload WITHOUT phone_number_id is
            // unroutable cross-tenant — it is skipped (the previous
            // "newest connection" fallback delivered signed payloads to
            // whichever org connected last). Present-but-unmatched ids also
            // skip: never route another org's messages.
            const phoneNumberId = value?.metadata?.phone_number_id;
            if (!phoneNumberId) continue;
            const conn = await db.channelConnection.findFirst({
              where: { channelType: "WHATSAPP", phoneNumberId, status: { in: ["CONNECTED", "PENDING"] } },
              select: { id: true, orgId: true },
            });
            if (!conn) continue; // unknown phone_number_id → not ours (or misconfigured) — never misroute

            // Per-connection throttle — bounds each tenant's inbound delivery
            // rate individually (Meta retries with backoff on sustained 429s).
            const rl = rateLimit(`wa-hook:${conn.id}`, 240, 60_000);
            if (!rl.ok) continue;

            const agent = await db.agent.findFirst({
              where: { orgId: conn.orgId, status: "ACTIVE" },
              orderBy: { createdAt: "asc" },
            });
            if (!agent) continue;

            // Contact continuity: resolve the sender's contact (stamping the
            // WhatsApp profile name when we must create one) so every message
            // from the same number lands on the SAME thread instead of
            // spawning a fresh conversation per message.
            const profileName = value?.contacts?.find((c) => c.wa_id === msg.from)?.profile?.name ?? null;
            let contact = await db.contact.findFirst({ where: { orgId: conn.orgId, phone } });
            if (!contact) {
              // Audit r2 (DB-7): the [orgId, phone] unique arbitrates two
              // concurrent Meta deliveries from the same number — the loser
              // re-fetches the winner's row instead of splitting the history.
              try {
                contact = await db.contact.create({
                  data: { orgId: conn.orgId, phone, name: profileName, channel: "WHATSAPP" },
                });
              } catch (err) {
                if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
                  contact = await db.contact.findFirst({ where: { orgId: conn.orgId, phone } });
                } else {
                  throw err;
                }
              }
              if (!contact) continue;
            }

            // Conversation continuity: one open thread per contact+channel
            // (created on first contact), then every turn runs against it.
            const conversationId = await resolveWhatsAppConversation({
              orgId: conn.orgId,
              agentId: agent.id,
              contactId: contact.id,
              channel: "WHATSAPP",
            });

            // Last-moment dedupe — shrink the replay race window before any work.
            const lastDupe = await db.message.findFirst({ where: { providerMessageId: msg.id } });
            if (lastDupe) continue;
            // ISSUE-012: record on the success path only — redeliveries inside
            // the window become cheap no-ops before any lookup; transient skips
            // (rate limit, unroutable tenant) stay unmarked so their Meta
            // redelivery still processes. providerMessageId stays the durable
            // backstop for everything past the window.
            if (markReplaySeen(msg.id)) continue;

            // runChatTurn is an async GENERATOR — it must be drained to execute.
            // (A bare `await runChatTurn(...)` resolves immediately and the whole
            // turn silently never runs.) Quota checks, idempotency conflicts and
            // per-turn failures surface as error events or throws — isolated by
            // the per-turn catch below. The drain itself runs AFTER the 200 via
            // `after()`; payload order is preserved by draining sequentially.
            const turn = {
              orgId: conn.orgId,
              agentId: agent.id,
              conversationId,
              channel: "WHATSAPP" as const,
              message: msg.text.body,
              contactId: contact.id,
              visitorId: null,
              waMessageId: msg.id,
              stream: false,
            };
            deferredTurns.push(async () => {
              try {
                for await (const ev of runChatTurn(turn)) {
                  if (ev.type === "error") {
                    logWarn("[wa-webhook] turn error", { code: ev.code, message: ev.message });
                  }
                }
              } catch (msgErr) {
                // Concurrent Meta retries can race the unique providerMessageId —
                // the losing insert throws and must not fail the whole webhook.
                const code = (msgErr as { code?: string })?.code;
                if (code === "P2002") return;
                logError("[wa-webhook] message failed", { err: msgErr });
              }
            });
          } catch (msgErr) {
            // Concurrent Meta retries can race the unique providerMessageId —
            // the losing insert throws and must not fail the whole webhook.
            const code = (msgErr as { code?: string })?.code;
            if (code === "P2002") continue;
            logError("[wa-webhook] message failed", { err: msgErr });
          }
        }
      }
    }

    // (Turn drains run via the `after()` hook registered above — the 200 is
    // flushed to Meta first, then the queued turns execute in payload order.)

    // Always 200 quickly — Meta retries on non-200
    return Response.json({ received: true });
  } catch (e) {
    logError("[wa-webhook]", { err: e });
    return Response.json({ received: true });
  }
}
