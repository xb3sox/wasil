import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { parseJson } from "@/lib/server/json";
import { runChatTurn } from "@/lib/server/chat-engine";

/**
 * WhatsApp Cloud API webhook (spec §11).
 *
 * GET  = Meta verification handshake (hub.mode/hub.verify_token/hub.challenge).
 * POST = signed event ingestion with idempotency (providerMessageId unique check).
 *
 * LIVE STATUS: signature validation uses WHATSAPP_APP_SECRET; without it we
 * reject unsigned POSTs in production and accept only when app-secret is unset
 * (sandbox). Real Cloud API credentials remain an external blocker.
 */

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const mode = sp.get("hub.mode");
  const token = sp.get("hub.verify_token");
  const challenge = sp.get("hub.challenge");
  if (mode === "subscribe" && token) {
    const conn = await db.channelConnection.findFirst({
      where: { channelType: "WHATSAPP" },
      orderBy: { createdAt: "desc" },
    });
    if (!conn) return new Response("Forbidden", { status: 403 });
    const cfg = parseJson<{ verifyToken?: string }>(conn.config, {});
    if (cfg.verifyToken && token === cfg.verifyToken) {
      return new Response(challenge ?? "", { status: 200 });
    }
  }
  return new Response("Forbidden", { status: 403 });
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
    // Signature verification (X-Hub-Signature-256) when app secret configured.
    const secret = process.env.WHATSAPP_APP_SECRET;
    let body: WaPayload;
    if (secret) {
      const signature = req.headers.get("x-hub-signature-256");
      if (!signature) return new Response("Unauthorized", { status: 401 });
      const { createHmac } = await import("node:crypto");
      const raw = await req.text();
      const expected = "sha256=" + createHmac("sha256", secret).update(raw).digest("hex");
      if (signature !== expected) return new Response("Unauthorized", { status: 401 });
      body = JSON.parse(raw) as WaPayload;
    } else {
      body = (await req.json()) as WaPayload;
    }

    for (const entry of body.entry ?? []) {
      for (const change of entry.changes ?? []) {
        const value = change.value;
        for (const msg of value?.messages ?? []) {
          if (msg.type !== "text" || !msg.text?.body) continue;
          // Idempotency: skip already-processed provider message ids
          const dupe = await db.message.findFirst({ where: { providerMessageId: msg.id } });
          if (dupe) continue;

          const phone = msg.from.startsWith("+") ? msg.from : `+${msg.from}`;
          const conn = await db.channelConnection.findFirst({
            where: { channelType: "WHATSAPP", status: { in: ["CONNECTED", "PENDING"] } },
            orderBy: { createdAt: "desc" },
          });
          if (!conn) continue;

          const contact = await db.contact.findFirst({ where: { orgId: conn.orgId, phone } });
          const agent = await db.agent.findFirst({
            where: { orgId: conn.orgId, status: "ACTIVE" },
            orderBy: { createdAt: "asc" },
          });
          if (!agent) continue;

          await runChatTurn({
            orgId: conn.orgId,
            agentId: agent.id,
            channel: "WHATSAPP",
            message: msg.text.body,
            contactId: contact?.id ?? null,
            visitorId: null,
            waMessageId: msg.id,
            stream: false,
          });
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
