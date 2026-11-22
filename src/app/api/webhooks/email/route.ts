import { NextRequest } from "next/server";
import { jsonError } from "@/lib/server/http";
import { db } from "@/lib/db";
import { enqueueJob } from "@/lib/server/jobs/enqueue";
import { rateLimit } from "@/lib/server/ratelimit";
import { EMAIL_WEBHOOK_SECRET, IS_PROD } from "@/lib/server/config";
import { logError } from "@/lib/server/logger";
import {
  normalizeInboundEmail,
  resolveEmailTargetOrg,
  findEmailContact,
  resolveEmailConversation,
  persistInboundEmailMessage,
} from "@/lib/server/email-channel";

/**
 * Email support channel inbound webhook (C4-a) — PROVIDER-AGNOSTIC.
 *
 * Any inbound-email provider (forwarding service, SES/Postmark/Resend
 * inbound parse, self-hosted imap bridge…) adapts its mail into the
 * normalized JSON payload and POSTs it here:
 *
 *   { messageId, fromEmail, fromName?, toEmail, subject, text,
 *     html?, inReplyTo?, references? }
 *
 * Same discipline as webhooks/whatsapp/route.ts (the product pattern this
 * channel mirrors):
 *  - raw-body HMAC: X-Webhook-Signature = hex sha256 HMAC of the exact body
 *    with EMAIL_WEBHOOK_SECRET, timing-safe compared. Without the secret the
 *    endpoint is disabled — cron-style 404 in production, 503 elsewhere
 *    (unsigned ingestion is never accepted anywhere).
 *  - memory-DoS guard: content-length bounded before buffering (413).
 *  - idempotency: providerMessageId unique + pre-persist find-or-create —
 *    redeliveries are cheap no-ops (a seen-cache is unnecessary here: unlike
 *    Meta's bursty redelivery window, mail forwarders retry on minute-scale
 *    schedules and the DB unique is the durable backstop; the job handler's
 *    answered-check absorbs in-flight job re-execution).
 *  - per-ORG rate limit after tenant resolution (email providers fan out from
 *    shared egress pools like Meta — an IP bucket would throttle the whole
 *    platform cross-tenant).
 *  - the AI turn is a DURABLE chat.turn job (ISSUE-126/D38), enqueued in
 *    payload order; the worker pokes within ~50ms and re-execution is a no-op
 *    via the pre-persisted providerMessageId row.
 *
 * Threading (email's own law): In-Reply-To/References matching a stored
 * EMAIL inbound's providerMessageId appends to that conversation; otherwise a
 * new conversation is created (title = subject, contact by fromEmail). See
 * lib/server/email-channel.ts for the full contract.
 *
 * LIVE STATUS: outbound replies ride RESEND_API_KEY (sandbox-mocked when
 * unset); inbound needs only this webhook + its secret. CSAT prompt is
 * deliberately NOT sent on EMAIL threads (documented follow-up — see
 * email-channel.ts header).
 */
export async function POST(req: NextRequest) {
  try {
    // Fail-closed gate: without EMAIL_WEBHOOK_SECRET the webhook cannot be
    // authenticated at all. Production hides the endpoint entirely (cron
    // pattern); everywhere else it refuses explicitly (WhatsApp pattern).
    const secret = EMAIL_WEBHOOK_SECRET;
    if (!secret) {
      if (IS_PROD) return new Response(null, { status: 404 });
      return jsonError("WEBHOOK_NOT_CONFIGURED", "قناة البريد غير مهيأة — أضف EMAIL_WEBHOOK_SECRET", 503);
    }

    const signature = req.headers.get("x-webhook-signature");
    if (!signature) return new Response("Unauthorized", { status: 401 });
    // Memory-DoS guard: normalized payloads are small JSON — refuse oversized
    // bodies before buffering them for the HMAC check.
    const contentLength = Number(req.headers.get("content-length") ?? "0");
    if (contentLength > 1024 * 1024) return new Response("Payload too large", { status: 413 });

    const { createHmac, timingSafeEqual } = await import("node:crypto");
    const raw = await req.text();
    const expected = createHmac("sha256", secret).update(raw).digest("hex");
    // Constant-time comparison — the same hardening class as the WhatsApp
    // webhook (length mismatch rejects before touching buffers).
    const a = Buffer.from(signature, "utf8");
    const b = Buffer.from(expected, "utf8");
    if (a.length !== b.length || !timingSafeEqual(a, b)) return new Response("Unauthorized", { status: 401 });

    const inbound = normalizeInboundEmail(JSON.parse(raw));
    if (!inbound) return Response.json({ received: true }); // malformed — ack, don't act

    // Idempotency: skip already-processed provider message ids.
    const dupe = await db.message.findFirst({ where: { providerMessageId: inbound.messageId } });
    if (dupe) return Response.json({ received: true });

    // Tenant resolution by the mailbox the customer wrote to (never a
    // "newest org" fallback — see resolveEmailTargetOrg). Unroutable mail is
    // acked and skipped: the provider did its job, we just have no home for it.
    const orgId = await resolveEmailTargetOrg(inbound.toEmail);
    if (!orgId) return Response.json({ received: true });

    // Per-org throttle — bounds each tenant's inbound delivery rate
    // individually (providers retry with backoff on sustained 429s).
    const rl = rateLimit(`email-hook:${orgId}`, 240, 60_000);
    if (!rl.ok) return Response.json({ received: true });

    const agent = await db.agent.findFirst({
      where: { orgId, status: "ACTIVE" },
      orderBy: { createdAt: "asc" },
    });
    if (!agent) return Response.json({ received: true });

    // Contact continuity by email (the WhatsApp path's phone equivalent).
    const contact = await findEmailContact({
      orgId,
      email: inbound.fromEmail,
      name: inbound.fromName,
    });
    if (!contact) return Response.json({ received: true });

    // Threading by RFC-5322 headers: a matching In-Reply-To/References id
    // joins that conversation, anything else opens a new EMAIL thread titled
    // with the subject.
    const conversationId = await resolveEmailConversation({
      orgId,
      agentId: agent.id,
      contactId: contact.id,
      subject: inbound.subject,
      inReplyTo: inbound.inReplyTo,
      references: inbound.references,
    });

    // Pre-persist the visitor row (email meta: subject + threading ids for
    // the outbound reply path). The engine's find-or-create ADOPTS it — a
    // concurrent redelivery racing the unique returns false (the winner
    // already enqueued the turn).
    const persisted = await persistInboundEmailMessage({ orgId, conversationId, email: inbound });
    if (!persisted) return Response.json({ received: true });

    // DURABLE AI TURN (D38) — identical handoff to the WhatsApp webhook: the
    // 200 ack goes out immediately, the worker drains runChatTurn within a
    // tick, and the pre-persisted providerMessageId row makes re-execution a
    // no-op.
    await enqueueJob({
      orgId,
      type: "chat.turn",
      payload: {
        orgId,
        agentId: agent.id,
        conversationId,
        channel: "EMAIL",
        message: inbound.text,
        contactId: contact.id,
        visitorId: null,
        waMessageId: inbound.messageId,
      },
    });
    // Unread badge (ISSUE-127 C3 wiring): every routed inbound increments the
    // org-level counter atomically after its turn is durably enqueued; the
    // read endpoint zeroes it on staff open. updateMany (not update): a
    // retention-deleted thread has nothing left to track.
    await db.conversation.updateMany({
      where: { id: conversationId },
      data: { unreadCount: { increment: 1 } },
    });

    // Always 200 quickly — providers retry on non-200.
    return Response.json({ received: true });
  } catch (e) {
    logError("[email-webhook]", { err: e });
    return Response.json({ received: true });
  }
}
