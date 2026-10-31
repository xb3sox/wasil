import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { parseJson } from "@/lib/server/json";
import { jsonError } from "@/lib/server/http";
import { runChatTurn } from "@/lib/server/chat-engine";
import { rateLimit, clientIp } from "@/lib/server/ratelimit";
import { API_ERROR_CODES } from "@/lib/types";

/**
 * WhatsApp Cloud API webhook (spec §11).
 *
 * GET  = Meta verification handshake (hub.mode/hub.verify_token/hub.challenge).
 * POST = signed event ingestion with idempotency (providerMessageId unique check).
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
    if (mode === "subscribe" && token) {
      // Multi-tenant match: scan every live connection's verifyToken — matching
      // only the globally newest org would break Meta verification for all
      // tenants connected before it (same class as the POST misrouting fix).
      const candidates = await db.channelConnection.findMany({
        where: { channelType: "WHATSAPP", status: { in: ["CONNECTED", "PENDING"] } },
        orderBy: { createdAt: "desc" },
        take: 25,
      });
      if (candidates.some((c) => parseJson<{ verifyToken?: string }>(c.config, {}).verifyToken === token)) {
        return new Response(challenge ?? "", { status: 200 });
      }
    }
    return new Response("Forbidden", { status: 403 });
  } catch (e) {
    console.error("[wa-webhook] verify handshake failed", e);
    return new Response("Forbidden", { status: 403 });
  }
}

interface WaPayload {
  entry?: {
    changes?: {
      value?: {
        messages?: { from: string; id: string; text?: { body?: string }; type?: string }[];
        contacts?: { profile?: { name?: string }; wa_id: string }[];
        metadata?: { phone_number_id?: string };
      };
    }[];
  }[];
}

export async function POST(req: NextRequest) {
  try {
    const rl = rateLimit(`wa-hook:${clientIp(req)}`, 60, 60_000);
    if (!rl.ok) return jsonError(API_ERROR_CODES.RATE_LIMIT, "عدد كبير من عمليات التسليم — حاول لاحقًا", 429);

    // Signature verification (X-Hub-Signature-256) when app secret configured.
    // Without the secret the webhook cannot be authenticated at all — refuse
    // ingestion (503) instead of blindly accepting unsigned payloads.
    const secret = process.env.WHATSAPP_APP_SECRET;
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
          if (msg.type !== "text" || !msg.text?.body) continue;
          // Idempotency: skip already-processed provider message ids
          const dupe = await db.message.findFirst({ where: { providerMessageId: msg.id } });
          if (dupe) continue;

          const phone = msg.from.startsWith("+") ? msg.from : `+${msg.from}`;
          // Tenant resolution: match the channel whose config carries the
          // phone_number_id Meta reports in value.metadata. Only when the
          // payload omits it entirely do we fall back to the most recent
          // connection — a *present but unmatched* phone_number_id must skip
          // (never route to another org's agent).
          const phoneNumberId = value?.metadata?.phone_number_id;
          let conn: { id: string; orgId: string } | null = null;
          if (phoneNumberId) {
            const candidates = await db.channelConnection.findMany({
              where: { channelType: "WHATSAPP", status: { in: ["CONNECTED", "PENDING"] } },
              orderBy: { createdAt: "desc" },
              take: 25,
            });
            conn = candidates.find((c) => parseJson<{ phoneNumberId?: string | null }>(c.config, {}).phoneNumberId === phoneNumberId) ?? null;
            if (!conn) continue; // unknown phone_number_id → not ours (or misconfigured) — never misroute
          } else {
            conn = await db.channelConnection.findFirst({
              where: { channelType: "WHATSAPP", status: { in: ["CONNECTED", "PENDING"] } },
              orderBy: { createdAt: "desc" },
            });
          }
          if (!conn) continue;

          const contact = await db.contact.findFirst({ where: { orgId: conn.orgId, phone } });
          const agent = await db.agent.findFirst({
            where: { orgId: conn.orgId, status: "ACTIVE" },
            orderBy: { createdAt: "asc" },
          });
          if (!agent) continue;

          // Last-moment dedupe — shrink the replay race window before any work.
          const lastDupe = await db.message.findFirst({ where: { providerMessageId: msg.id } });
          if (lastDupe) continue;

          // runChatTurn is an async GENERATOR — it must be drained to execute.
          // (A bare `await runChatTurn(...)` resolves immediately and the whole
          // turn silently never runs.) Quota checks, idempotency conflicts and
          // per-turn failures surface as error events or throws — isolate them
          // per message so one bad turn never aborts the rest of the payload.
          try {
            for await (const ev of runChatTurn({
              orgId: conn.orgId,
              agentId: agent.id,
              channel: "WHATSAPP",
              message: msg.text.body,
              contactId: contact?.id ?? null,
              visitorId: null,
              waMessageId: msg.id,
              stream: false,
            })) {
              if (ev.type === "error") {
                console.warn("[wa-webhook] turn error:", ev.code, ev.message);
              }
            }
          } catch (turnErr) {
            // Concurrent Meta retries can race the unique providerMessageId —
            // the losing insert throws and must not fail the whole webhook.
            const code = (turnErr as { code?: string })?.code;
            if (code === "P2002") continue;
            console.error("[wa-webhook] turn failed:", turnErr);
          }
        }
      }
    }
    // Always 200 quickly — Meta retries on non-200
    return Response.json({ received: true });
  } catch (e) {
    console.error("[wa-webhook]", e);
    return Response.json({ received: true });
  }
}
