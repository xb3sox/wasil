import { NextRequest, after } from "next/server";
import { db } from "@/lib/db";
import { handleApiError, jsonOk, HttpError } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/guard";
import { toConversationDTO } from "@/lib/server/serialize";
import { generateConversationSummary } from "@/lib/server/summary";
import { audit, AUDIT_ACTIONS } from "@/lib/server/audit";
import { createNotifications, emitWebhooks } from "@/lib/server/integrations";
import { logError } from "@/lib/server/logger";
import { emitAnalyticsEvent } from "@/lib/server/analytics-events";
import { API_ERROR_CODES } from "@/lib/types";

export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireAuth("SUPPORT_AGENT");
    const { id } = await params;
    const conv = await db.conversation.findUnique({ where: { id } });
    if (!conv || conv.orgId !== ctx.orgId) throw new HttpError(API_ERROR_CODES.NOT_FOUND, "المحادثة غير موجودة", 404);

    // F-07 (audit): the takeover is three writes that must land together — a
    // partial commit (HUMAN mode without the join notice, or a notice without
    // the inbox bump) would leave the thread half-taken-over.
    //
    // Audit r2 (FN-7, corrected per GATE-3): the flip is conditional on
    // status != RESOLVED so a resolved thread cannot be re-activated via the
    // API (the UI hides the button; the server now enforces it) and the 409
    // path rolls back cleanly. Reassignment between staff on an active human
    // thread is ALLOWED by design (lead steals/absorbs a thread); RESOLVED is
    // the only terminal state the API refuses to resurrect.
    await db.$transaction(async (tx) => {
      const claim = await tx.conversation.updateMany({
        where: { id, orgId: ctx.orgId, status: { not: "RESOLVED" } },
        data: { handlingMode: "HUMAN", status: "HUMAN_HANDLING", assignedUserId: ctx.userId },
      });
      if (claim.count === 0) {
        throw new HttpError(API_ERROR_CODES.CONFLICT, "المحادثة مغلقة أو استُلمت للتو — حدّث الصفحة", 409);
      }
      await tx.message.create({
        data: {
          conversationId: id, orgId: ctx.orgId, senderType: "SYSTEM",
          content: `انضم ${ctx.userName} من فريق خدمة العملاء — الردود الآلية متوقفة الآن`,
        },
      });
      // Match chat-engine behavior: every appended message bumps lastMessageAt,
      // otherwise the inbox (sorted by lastMessageAt) buries the thread a human
      // just took over.
      await tx.conversation.update({ where: { id }, data: { lastMessageAt: new Date() } });
    });
    await audit({ orgId: ctx.orgId, actorRef: ctx.userName, action: AUDIT_ACTIONS.CONVERSATION_TAKEOVER, resourceRef: id });
    // Funnel event (ISSUE-110 phase 7): staff accepted the handoff — the
    // middle step of the handoff_requested → accepted → completed funnel.
    await emitAnalyticsEvent({ orgId: ctx.orgId, agentId: conv.agentId, eventType: "handoff_accepted", entityRef: id, metadata: { takenOverBy: ctx.userName } });
    createNotifications(ctx.orgId, [{ type: "ESCALATION", title: `${ctx.userName} استلم محادثة`, body: "تم إيقاف الردود الآلية لهذه المحادثة", resourceRef: id }]);
    emitWebhooks(ctx.orgId, "conversation.escalated", { conversationId: id, reason: "HUMAN_TAKEOVER", takenOverBy: ctx.userName });

    // Chatbase-parity: auto handoff summary AFTER the takeover commits. `after()`
    // runs post-response, so takeover latency stays at its DB-transaction cost;
    // the full try/catch guarantees the takeover NEVER fails because of it — a
    // summary is context enrichment, not part of the takeover contract.
    after(async () => {
      try {
        await generateConversationSummary(id);
      } catch (err) {
        logError("[takeover] auto-summary failed", { err });
      }
    });

    const fresh = await db.conversation.findUnique({
      where: { id },
      include: {
        agent: { select: { name: true } },
        contact: { select: { id: true, name: true, phone: true, email: true } },
        assignedTo: { select: { id: true, name: true } },
        labels: { include: { label: true }, orderBy: { label: { createdAt: "asc" } } },
        _count: { select: { messages: true } },
      },
    });
    return jsonOk(toConversationDTO(fresh!));
  } catch (e) {
    return handleApiError(e);
  }
}
