import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { handleApiError, jsonOk, HttpError } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/guard";
import { toMessageDTO } from "@/lib/server/serialize";
import { audit, AUDIT_ACTIONS } from "@/lib/server/audit";
import { rateLimit } from "@/lib/server/ratelimit";
import { API_ERROR_CODES } from "@/lib/types";
import { z } from "zod";
import { parseBody } from "@/lib/server/http";
import { stripBidiOverrides } from "@/lib/sanitize";

async function getOrgConversation(orgId: string, id: string) {
  const conv = await db.conversation.findUnique({ where: { id } });
  if (!conv || conv.orgId !== orgId) throw new HttpError(API_ERROR_CODES.NOT_FOUND, "المحادثة غير موجودة", 404);
  return conv;
}

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireAuth("SUPPORT_AGENT");
    const { id } = await params;
    await getOrgConversation(ctx.orgId, id);
    // Newest window, chronologically ordered — "asc" + take returned the
    // OLDEST 300, silently hiding the most recent turns of long threads.
    const messages = await db.message.findMany({
      where: { conversationId: id },
      orderBy: { createdAt: "desc" },
      take: 300,
    });
    return jsonOk(messages.reverse().map(toMessageDTO));
  } catch (e) {
    return handleApiError(e);
  }
}

const sendSchema = z.object({
  /* ISSUE-127 C1: bidi/URL sanitation (lib/sanitize) — Trojan-Source
   * overrides stripped BEFORE the length cap; the 4000-char rejection
   * itself is unchanged (nothing is truncated that zod would reject). */
  content: z.string().transform(stripBidiOverrides).pipe(z.string().min(1).max(4000)),
  asNote: z.boolean().optional(),
});

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireAuth("SUPPORT_AGENT");
    // Outbound human messages hit the WhatsApp/provider pipeline downstream —
    // cap runaway loops per user.
    const rl = rateLimit(`reply:${ctx.userId}`, 60, 60_000);
    if (!rl.ok) throw new HttpError(API_ERROR_CODES.RATE_LIMIT, "عدد كبير من الرسائل — انتظر قليلًا ثم أعد", 429);
    const { id } = await params;
    const conv = await getOrgConversation(ctx.orgId, id);
    const { content, asNote } = await parseBody(req, sendSchema);

    if (asNote) {
      const msg = await db.message.create({
        data: { conversationId: id, orgId: ctx.orgId, senderType: "NOTE", senderRef: ctx.userId, content, meta: JSON.stringify({ note: true }) },
      });
      return jsonOk(toMessageDTO(msg), { status: 201 });
    }

    // Human reply → suspend AI automation, assign to replying staff (spec §12).
    // Sandbox honesty: outbound WhatsApp sending isn't wired yet (external
    // blocker) — non-widget replies are marked PENDING instead of pretending
    // SENT (the visitor poll endpoint is WIDGET-scoped, so those threads can't
    // receive them).
    const outboundWired = conv.channel === "WIDGET" || conv.channel === "PLAYGROUND";
    // F-07 (audit): appending the reply and flipping the conversation to
    // HUMAN_HANDLING must commit together — a reply without the takeover flip
    // (or the flip without the reply) leaves inbox state inconsistent with
    // the transcript.
    const msg = await db.$transaction(async (tx) => {
      const created = await tx.message.create({
        data: {
          conversationId: id, orgId: ctx.orgId, senderType: "AGENT", senderRef: ctx.userId,
          content, deliveryStatus: outboundWired ? "SENT" : "PENDING",
        },
      });
      // Audit r5 (R5A-2): the flip used to be unconditional, so posting a
      // staff reply to a RESOLVED thread silently resurrected it — the exact
      // outcome takeover refuses ("RESOLVED is the only terminal state the API
      // refuses to resurrect", FN-7). Parity: the flip is conditional on
      // status != RESOLVED; reopening runs through resume-ai like every other
      // path (the composer banner already routes staff there).
      const flip = await tx.conversation.updateMany({
        where: { id, orgId: ctx.orgId, status: { not: "RESOLVED" } },
        data: {
          handlingMode: "HUMAN",
          status: "HUMAN_HANDLING",
          assignedUserId: ctx.userId,
          lastMessageAt: new Date(),
        },
      });
      if (flip.count === 0) {
        throw new HttpError(API_ERROR_CODES.CONFLICT, "المحادثة مغلقة — استئناف الردود متاح من زر استئناف الذكاء الاصطناعي", 409);
      }
      return created;
    });
    await audit({ orgId: ctx.orgId, actorRef: ctx.userName, action: AUDIT_ACTIONS.CONVERSATION_TAKEOVER, resourceRef: id, metadata: { via: "reply" } });
    return jsonOk(toMessageDTO(msg), { status: 201 });
  } catch (e) {
    return handleApiError(e);
  }
}
