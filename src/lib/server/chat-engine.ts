import "server-only";
import { db } from "@/lib/db";
import { retrieve, citationsOf } from "./rag";
import { runAgentTurn, parseDirectives, detectLanguage, type StreamEvent } from "./ai";
import { recordUsage, estimateCost, chatQuotaViolation } from "./usage";
import { audit, AUDIT_ACTIONS } from "./audit";
import { toAgentDTO } from "./serialize";
import type { MessageMeta, AgentActions } from "@/lib/types";

export interface ChatEngineParams {
  orgId: string;
  agentId: string;
  conversationId?: string | null;
  visitorId?: string | null;
  channel: "WIDGET" | "WHATSAPP" | "WHATSAPP_SIM" | "PLAYGROUND";
  message: string;
  contactId?: string | null;
  waMessageId?: string | null;
  stream?: boolean;
}

const LEAD_FIELDS = ["name", "phone", "email"];

/**
 * Full agent turn as a stream of SSE events:
 * meta → deltas → actions → done. Shared by playground, website widget and WhatsApp handler.
 * Security: tenant-scoped resolution, human-handling suspension, quota check, deterministic actions.
 */
export async function* runChatTurn(params: ChatEngineParams): AsyncGenerator<StreamEvent> {
  const { orgId, agentId, channel, message } = params;

  const agent = await db.agent.findFirst({ where: { id: agentId, orgId } });
  if (!agent) {
    yield { type: "error", code: "NOT_FOUND", message: "الوكيل غير موجود" };
    return;
  }
  const agentDto = toAgentDTO(agent);

  if (agentDto.status === "PAUSED" || agentDto.status === "ARCHIVED") {
    yield {
      type: "error",
      code: "AGENT_PAUSED",
      message: agentDto.status === "PAUSED" ? "الوكيل موقوف مؤقتًا حاليًا — جرّب لاحقًا أو تواصل مع الفريق." : "هذا الوكيل مؤرشف.",
    };
    return;
  }

  // Quota enforcement for every entry point (defense-in-depth — routes also
  // pre-check for clean HTTP 429s before the SSE stream starts). Runs before
  // any billable work: no conversation, no visitor message, no usage row.
  const quota = await chatQuotaViolation(orgId, agentId);
  if (quota) {
    yield { type: "error", code: "QUOTA_EXCEEDED", message: quota.message };
    return;
  }

  let conversation = params.conversationId
    ? await db.conversation.findFirst({ where: { id: params.conversationId, orgId } })
    : null;
  if (!conversation) {
    conversation = await db.conversation.create({
      data: {
        orgId, agentId, channel,
        visitorId: params.visitorId ?? null,
        contactId: params.contactId ?? null,
        status: "AI_HANDLING", handlingMode: "AI",
      },
    });
  }
  yield { type: "meta", conversationId: conversation.id };

  // Human owns this conversation → AI stays suspended (spec §12). An ESCALATED
  // conversation is also waiting for a human — the visitor was already told a
  // teammate will join, so the AI must not keep answering underneath it
  // (resume-ai resets both fields when staff hands the thread back).
  if (conversation.handlingMode === "HUMAN" || conversation.status === "ESCALATED") {
    yield { type: "error", code: "HUMAN_HANDLING", message: "المحادثة يديرها أحد موظفينا الآن." };
    return;
  }

  const visitorMsg = await db.message.create({
    data: {
      conversationId: conversation.id, orgId, senderType: "VISITOR", content: message,
      deliveryStatus: "SENT", providerMessageId: params.waMessageId ?? null,
      meta: JSON.stringify({ simulation: channel === "WHATSAPP_SIM" }),
    },
  });

  const retrieved = await retrieve(orgId, agentId, message, 6, 0.05);
  const citations = citationsOf(retrieved);
  yield { type: "meta", conversationId: conversation.id, sources: citations };

  const org = await db.organization.findUnique({ where: { id: orgId } });
  // Latest 16 turns (newest-first query, then chronological) — "asc" + take
  // would grab the OLDEST messages of a long conversation instead.
  const history = await db.message.findMany({
    where: { conversationId: conversation.id, senderType: { in: ["VISITOR", "AI", "AGENT"] } },
    orderBy: { createdAt: "desc" },
    take: 16,
  });
  const hist = history
    .reverse()
    .filter((m) => m.id !== visitorMsg.id)
    .map((m) => ({ role: (m.senderType === "VISITOR" ? "user" : "assistant") as "user" | "assistant", content: m.content }));

  const lang = detectLanguage(message);
  let full = "";
  let usage = { inputTokens: 0, outputTokens: 0 };
  let failed = false;

  // Directive scrubber: never stream "[[LEAD]]"-style machine directives to the client.
  // Complete "[[...]]" pairs are dropped mid-stream; a possibly-partial "[[" is
  // held back until it resolves either way. Visible text after a directive must
  // keep streaming (the old hold-everything-from-the-first-[" logic swallowed it).
  let pending = "";
  const scrubYield = function* (buf: string): Generator<StreamEvent> {
    pending += buf;
    for (;;) {
      const idx = pending.indexOf("[[");
      if (idx < 0) {
        // No directive — emit all but the last 2 chars (possible partial "[[").
        const safeUpTo = Math.max(0, pending.length - 2);
        const emit = pending.slice(0, safeUpTo);
        if (emit) yield { type: "delta", text: emit };
        pending = pending.slice(safeUpTo);
        return;
      }
      if (idx > 0) {
        // Text before the directive is always safe to stream.
        yield { type: "delta", text: pending.slice(0, idx) };
        pending = pending.slice(idx);
      }
      const end = pending.indexOf("]]", 2);
      if (end < 0) return; // directive incomplete — hold until more text arrives
      // Drop the whole "[[...]]" directive and keep scanning the remainder.
      pending = pending.slice(end + 2);
    }
  };

  for await (const ev of runAgentTurn({
    agent: agentDto,
    orgName: org?.name ?? "",
    businessDescription: org?.description ?? null,
    history: hist,
    userMessage: message,
    lang: lang === "en" ? "en" : "ar",
    retrieved,
    stream: params.stream ?? false,
  })) {
    if (ev.type === "done") {
      full = ev.text ?? "";
      usage = ev.usage ?? usage;
    } else if (ev.type === "delta") {
      yield* scrubYield(ev.text ?? "");
    } else if (ev.type === "error") {
      failed = true;
      yield ev;
      await db.message.create({
        data: { conversationId: conversation.id, orgId, senderType: "SYSTEM", content: ev.message ?? "تعذر توليد الرد", deliveryStatus: "FAILED" },
      });
      return;
    }
  }
  if (failed) return;
  if (!full.trim()) {
    yield { type: "error", code: "AI_EMPTY", message: lang === "en" ? "Empty response — please retry." : "رد فارغ من المزود — حاول مجددًا." };
    return;
  }

  const { clean, lead, appointment, escalate } = parseDirectives(full);
  // End of turn: apply the same cleanup to whatever is still held — remove all
  // complete "[[...]]" directives and drop an unterminated trailing "[[..."
  // (bracketed single tokens like [مصدر] remain visible).
  let tail = pending;
  for (;;) {
    const idx = tail.indexOf("[[");
    if (idx < 0) break;
    const end = tail.indexOf("]]", idx + 2);
    if (end < 0) {
      tail = tail.slice(0, idx);
      break;
    }
    tail = tail.slice(0, idx) + tail.slice(end + 2);
  }
  pending = "";
  if (tail) yield { type: "delta", text: tail };
  const actions: AgentActions = agentDto.actions ?? {};

  const aiMsg = await db.message.create({
    data: {
      conversationId: conversation.id, orgId, senderType: "AI", content: clean || full,
      deliveryStatus: "SENT",
      meta: JSON.stringify({
        citations, tokens: usage.outputTokens,
        leadFields: actions.captureLead ? LEAD_FIELDS : undefined,
      } satisfies MessageMeta),
    },
  });
  await db.conversation.update({ where: { id: conversation.id }, data: { lastMessageAt: new Date() } });

  await recordUsage({
    orgId, agentId, operation: "CHAT",
    inputTokens: usage.inputTokens, outputTokens: usage.outputTokens,
    providerCost: estimateCost(usage.inputTokens, usage.outputTokens),
    billableUnits: 1,
  });
  await db.analyticsEvent.create({ data: { orgId, agentId, eventType: "message_sent", entityRef: aiMsg.id } });

  // ── Deterministic business actions (audited) ──
  if (lead && actions.captureLead) {
    // One lead per conversation — the model may re-emit [[LEAD]] on later turns.
    const existingLead = await db.lead.findFirst({ where: { conversationId: conversation.id } });
    if (!existingLead) {
      const contact = conversation.contactId
        ? null
        : await db.contact.create({ data: { orgId, name: lead.name ?? "عميل محتمل", phone: lead.phone ?? null, channel, visitorId: params.visitorId ?? null } });
      await db.lead.create({
        data: {
          orgId, contactId: conversation.contactId ?? contact?.id ?? null, conversationId: conversation.id,
          name: lead.name ?? "عميل محتمل", phone: lead.phone ?? null, interest: message.slice(0, 120), status: "NEW", source: channel,
        },
      });
      if (contact) await db.conversation.update({ where: { id: conversation.id }, data: { contactId: contact.id } });
      await db.analyticsEvent.create({ data: { orgId, agentId, eventType: "lead_created", entityRef: conversation.id } });
      await audit({ orgId, actorType: "SYSTEM", action: AUDIT_ACTIONS.LEAD_CREATE, resourceRef: conversation.id, metadata: { channel } });
      yield { type: "action", action: "lead_created" };
    }
  }

  if (appointment && actions.appointmentBooking && /^\d{4}-\d{2}-\d{2}$/.test(appointment.date) && /^\d{1,2}:\d{2}$/.test(appointment.time)) {
    const contact = conversation.contactId
      ? null
      : await db.contact.create({ data: { orgId, channel, visitorId: params.visitorId ?? null } });
    await db.appointmentRequest.create({
      data: {
        orgId, contactId: conversation.contactId ?? contact?.id ?? null, conversationId: conversation.id,
        service: appointment.service.slice(0, 160), preferredDate: appointment.date, preferredTime: appointment.time,
        status: "REQUESTED", timezone: org?.timezone ?? "Asia/Riyadh",
      },
    });
    if (contact) await db.conversation.update({ where: { id: conversation.id }, data: { contactId: contact.id } });
    await db.analyticsEvent.create({ data: { orgId, agentId, eventType: "appointment_requested", entityRef: conversation.id } });
    await audit({ orgId, actorType: "SYSTEM", action: AUDIT_ACTIONS.APPOINTMENT_CREATE, resourceRef: conversation.id });
    yield { type: "action", action: "appointment_created" };
  }

  if (escalate) {
    await db.conversation.update({
      where: { id: conversation.id },
      data: { status: "ESCALATED", escalationReason: lang === "en" ? "Customer requested a human" : "طلب العميل التحدث مع موظف" },
    });
    await db.message.create({
      data: {
        conversationId: conversation.id, orgId, senderType: "SYSTEM",
        content: lang === "en" ? "Conversation transferred to the team — a teammate will join shortly." : "تم تحويل المحادثة لموظف — بانتظار انضمام أحد أعضاء الفريق",
      },
    });
    await db.analyticsEvent.create({ data: { orgId, agentId, eventType: "escalated", entityRef: conversation.id } });
    yield { type: "action", action: "escalated" };
  }

  yield { type: "done", messageId: aiMsg.id, conversationId: conversation.id, usage: { inputTokens: usage.inputTokens, outputTokens: usage.outputTokens } };
}

/**
 * Bridges an async generator into an SSE ReadableStream.
 * Client disconnects (tab close) make `controller.enqueue` throw — every write
 * is guarded so the stream never crashes mid-turn. The generator is still
 * drained to completion: the AI reply and the billable usage row must be
 * persisted even when the visitor disappears mid-stream.
 */
export function sseStream(gen: AsyncGenerator<StreamEvent>): ReadableStream {
  const encoder = new TextEncoder();
  return new ReadableStream({
    async start(controller) {
      let closed = false;
      const send = (payload: string) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(payload));
        } catch {
          closed = true; // client disconnected — keep draining silently
        }
      };
      try {
        for await (const ev of gen) {
          send(`data: ${JSON.stringify(ev)}\n\n`);
        }
      } catch (e) {
        console.error("[sse] stream error", e);
        send(`data: ${JSON.stringify({ type: "error", code: "INTERNAL", message: "خطأ داخلي" })}\n\n`);
      }
      send("data: [DONE]\n\n");
      if (!closed) {
        try {
          controller.close();
        } catch {
          /* already closed by the consumer */
        }
      }
    },
  });
}
