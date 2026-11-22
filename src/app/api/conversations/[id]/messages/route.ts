import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { handleApiError, jsonOk, HttpError } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/guard";
import { toMessageDTO } from "@/lib/server/serialize";
import { audit, AUDIT_ACTIONS } from "@/lib/server/audit";
import { rateLimit } from "@/lib/server/ratelimit";
import { API_ERROR_CODES, MESSAGES_PAGE_SIZE } from "@/lib/types";
import { z } from "zod";
import { parseBody } from "@/lib/server/http";
import { stripBidiOverrides } from "@/lib/sanitize";
import { deliverStaffReplyEmail } from "@/lib/server/email-channel";

async function getOrgConversation(orgId: string, id: string) {
  const conv = await db.conversation.findUnique({ where: { id } });
  if (!conv || conv.orgId !== orgId) throw new HttpError(API_ERROR_CODES.NOT_FOUND, "المحادثة غير موجودة", 404);
  return conv;
}

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireAuth("SUPPORT_AGENT");
    const { id } = await params;
    await getOrgConversation(ctx.orgId, id);

    /* C4-b — cursor pagination ("load older"). `before` is the id of the
     * OLDEST message the caller holds; the page returned is everything
     * strictly older, same DESC scan as the newest window. The cursor is an
     * id (not a raw timestamp) because the caller always holds a message to
     * point at, and the server resolves it to the (createdAt, id) keyset
     * tuple the composite [conversationId, createdAt] index serves — the id
     * leg is the tiebreak that makes the order TOTAL (webhook bursts share
     * createdAt; timestamps alone would let pages overlap or skip). */
    const sp = req.nextUrl.searchParams;
    const parsed = z
      .object({ before: z.string().min(1).max(64).optional() })
      .safeParse({ before: sp.get("before") ?? undefined });
    if (!parsed.success) throw new HttpError(API_ERROR_CODES.VALIDATION, "مؤشر ترقيم غير صالح", 400);
    const { before } = parsed.data;

    let keyset: { createdAt: Date; id: string } | null = null;
    if (before) {
      const anchor = await db.message.findUnique({
        where: { id: before },
        select: { id: true, createdAt: true, conversationId: true },
      });
      /* Unknown id, or an id belonging to ANOTHER conversation (stale client
       * cursor / cross-thread probe): 400, not an empty hasMore:false page —
       * an empty page would make the transcript silently declare "beginning
       * of history reached", the exact quiet-data-hiding C4-b exists to fix. */
      if (!anchor || anchor.conversationId !== id) {
        throw new HttpError(API_ERROR_CODES.VALIDATION, "مؤشر ترقيم غير صالح لهذه المحادثة", 400);
      }
      keyset = { createdAt: anchor.createdAt, id: anchor.id };
    }

    // Newest window, chronologically ordered — "asc" + take returned the
    // OLDEST 300, silently hiding the most recent turns of long threads.
    const rows = await db.message.findMany({
      where: {
        conversationId: id,
        ...(keyset
          ? { OR: [{ createdAt: { lt: keyset.createdAt } }, { createdAt: keyset.createdAt, id: { lt: keyset.id } }] }
          : {}),
      },
      // Secondary id key completes the total order (see cursor note) — it
      // also makes the no-cursor newest window deterministic across calls.
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      // take+1 probe: hasMore without a second COUNT query (list-route pattern).
      take: MESSAGES_PAGE_SIZE + 1,
    });
    const hasMore = rows.length > MESSAGES_PAGE_SIZE;
    const page = (hasMore ? rows.slice(0, MESSAGES_PAGE_SIZE) : rows).reverse();
    return jsonOk({ messages: page.map(toMessageDTO), hasMore });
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
    /* ISSUE-127 C4 — EMAIL channel outbound: a staff reply on an EMAIL thread
     * is delivered via Resend (RFC-5322 threading headers, mock in sandbox —
     * deliverStaffReplyEmail never throws; its [email:mock] outcome is the
     * honesty trail). Fire-and-forget: the reply row already committed, the
     * delivery result rides the email.ts contract, not this response. */
    if (conv.channel === "EMAIL") {
      void deliverStaffReplyEmail({ orgId: ctx.orgId, conversationId: id, text: content });
    }
    return jsonOk(toMessageDTO(msg), { status: 201 });
  } catch (e) {
    return handleApiError(e);
  }
}
