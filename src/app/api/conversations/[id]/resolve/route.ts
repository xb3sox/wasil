import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { handleApiError, jsonOk, HttpError } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/guard";
import { toConversationDTO } from "@/lib/server/serialize";
import { audit, AUDIT_ACTIONS } from "@/lib/server/audit";
import { emitAnalyticsEvent } from "@/lib/server/analytics-events";
import { sendCsatPromptIfEligible } from "@/lib/server/csat";
import { API_ERROR_CODES } from "@/lib/types";

export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireAuth("SUPPORT_AGENT");
    const { id } = await params;
    const conv = await db.conversation.findUnique({ where: { id } });
    if (!conv || conv.orgId !== ctx.orgId) throw new HttpError(API_ERROR_CODES.NOT_FOUND, "المحادثة غير موجودة", 404);

    await db.conversation.update({ where: { id }, data: { status: "RESOLVED" } });
    await audit({ orgId: ctx.orgId, actorRef: ctx.userName, action: AUDIT_ACTIONS.CONVERSATION_RESOLVE, resourceRef: id });
    // Funnel event (ISSUE-110 phase 7): only a thread a HUMAN owned counts as
    // handoff completion — resolving an AI-handled conversation is not a
    // handoff (it never entered the human loop).
    if (conv.handlingMode === "HUMAN" || conv.status === "ESCALATED") {
      await emitAnalyticsEvent({ orgId: ctx.orgId, agentId: conv.agentId, eventType: "handoff_completed", entityRef: id, metadata: { resolvedBy: ctx.userName } });
    }

    /* ISSUE-127 C3 (2026-11-22) — in-thread CSAT prompt (WhatsApp + widget
     * parity): the widget carries a DOM rate row; WhatsApp threads had none,
     * so the analytics CSAT card under-counted the persona's MAIN channel. A
     * WHATSAPP* thread that TRANSITIONS to RESOLVED auto-sends ONE localized
     * 👍/👎 prompt (lib/server/csat.ts owns the state machine — the prompt
     * row's meta IS the pending flag; the webhook consumes it on the next
     * inbound). Guards: an actual transition only (a re-resolve of an already
     * RESOLVED thread never re-prompts), WHATSAPP/WHATSAPP_SIM only (never
     * PLAYGROUND; never WIDGET, whose rate row already owns CSAT). */
    if (conv.status !== "RESOLVED" && (conv.channel === "WHATSAPP" || conv.channel === "WHATSAPP_SIM")) {
      await sendCsatPromptIfEligible(conv);
    }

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
