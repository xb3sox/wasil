import "server-only";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { retrieve, citationsOf } from "./rag";
import { runAgentTurn, parseDirectives, detectLanguage, ESCALATION_REASONS, type StreamEvent } from "./ai";
import { estimateCost, chatQuotaViolation, sandboxAccessViolation, type Entitlements } from "./usage";
import { hashToken } from "./auth";
import { audit, AUDIT_ACTIONS } from "./audit";
import { createNotifications, emitWebhooks } from "./integrations";
import { toAgentDTO } from "./serialize";
import { createDirectiveScrubber } from "./directives";
import { acquireTurnLock } from "./chat-locks";
import { runCustomActions } from "./custom-actions";
import { emitAnalyticsEvent, isFirstOccurrence, noteLiveConversationCreated } from "./analytics-events";
import { logError } from "./logger";
import { parseBusinessHours, isWithinBusinessHours, DEFAULT_AWAY_MESSAGE, DEFAULT_TZ } from "./business-hours";
import type { MessageMeta, AgentActions } from "@/lib/types";

export interface ChatEngineParams {
  orgId: string;
  agentId: string;
  conversationId?: string | null;
  visitorId?: string | null;
  // Server-issued capability token (widget sessions) — stamped as a SHA-256
  // hash onto NEWLY created conversations so the fallback create path stays
  // bound too (raw token never touches the DB — same policy as Session rows).
  sessionToken?: string | null;
  // API-3 (audit): the public REST API (POST /api/v1/messages) runs stateless
  // one-shot turns — a fresh Conversation row per call. "API" is a NEW channel
  // marker (DB column is a free-form string) so retention/ops can target these
  // rows; the retention sweep already ages them by lastMessageAt, the channel
  // just makes them filterable.
  channel: "WIDGET" | "WHATSAPP" | "WHATSAPP_SIM" | "PLAYGROUND" | "API" | "EMAIL";
  message: string;
  contactId?: string | null;
  waMessageId?: string | null;
  stream?: boolean;
  // PERF-2 (audit): routes that already loaded org entitlements for their own
  // quota pre-check (widget message, v1/messages) pass them here so the
  // engine's defense-in-depth check doesn't re-run the same ~11 aggregate
  // queries per turn. OPTIONAL on purpose: WhatsApp/webhook/playground callers
  // omit it and the engine computes internally as before.
  precomputedEntitlements?: Entitlements;
}

/** Localized labels for the escalation reason enum (inbox displays these). */
const ESCALATION_LABELS: Record<string, [string, string]> = {
  [ESCALATION_REASONS.CUSTOMER_REQUEST]: ["طلب العميل التحدث مع موظف", "Customer requested a human"],
  [ESCALATION_REASONS.INSUFFICIENT_INFO]: ["المعلومة غير متوفرة في قاعدة المعرفة", "Information not available in the knowledge base"],
  [ESCALATION_REASONS.BUSINESS_RULE]: ["طلب خارج نطاق صلاحيات الوكيل", "Request beyond the agent's scope"],
  [ESCALATION_REASONS.ACTION_APPROVAL]: ["الإجراء يحتاج موافقة الفريق", "Action requires team approval"],
  [ESCALATION_REASONS.REPEATED_UNRESOLVED]: ["تعذّر فهم الطلب بعد محاولات متكررة", "Request not understood after repeated attempts"],
};

/** Calendar-valid appointment slot check — regexes alone accept 2025-13-45. */
function validAppointmentSlot(date: string, time: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{1,2}:\d{2}$/.test(time)) return false;
  const [y, m, d] = date.split("-").map(Number);
  const [hh, mm] = time.split(":").map(Number);
  if (m < 1 || m > 12 || d < 1 || d > 31 || hh > 23 || mm > 59) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

/**
 * Full agent turn as a stream of SSE events:
 * meta → deltas → actions → done. Shared by playground, website widget and WhatsApp handler.
 * Security: tenant-scoped resolution, human-handling suspension, quota check, deterministic actions.
 */
export async function* runChatTurn(params: ChatEngineParams): AsyncGenerator<StreamEvent> {
  const { orgId, agentId, channel, message } = params;
  const streamed = params.stream ?? false;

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

  // ── Sandbox isolation (ISSUE-110 phase 1) ──
  // PLAYGROUND turns are internal testing: conversations + messages persist
  // (onboarding "testAgent" and the panel's thread continuity depend on them),
  // but every LIVE side effect is suppressed — no billing rows, no quota
  // consumption, no analytics events, no custom-action outbound HTTP, no
  // leads/appointments/escalations/notifications/webhooks.
  const isSandbox = channel === "PLAYGROUND";

  // Quota enforcement for every entry point (defense-in-depth — routes also
  // pre-check for clean HTTP 429s before the SSE stream starts). Runs before
  // any billable work: no conversation, no visitor message, no usage row.
  // Sandbox turns keep ONLY the suspension + trial gates (a suspended or
  // expired workspace tests nothing) — billable caps never apply.
  const quota = isSandbox
    ? await sandboxAccessViolation(orgId)
    : await chatQuotaViolation(orgId, agentId, params.precomputedEntitlements);
  if (quota) {
    // Funnel event (ISSUE-110 phase 7): engine-level quota walls also mark
    // limit_reached (live turns only — sandbox never writes analytics).
    if (!isSandbox) {
      await emitAnalyticsEvent({ orgId, agentId, eventType: "limit_reached" });
    }
    yield { type: "error", code: "QUOTA_EXCEEDED", message: quota.message };
    return;
  }

  // ── Usage reservation (TOCTOU fix) ──
  // The quota check above reads a SUM; N concurrent turns across different
  // conversations all used to pass it and overshoot the monthly cap by the
  // full generation window (up to 60 s each). Reserving the one billable unit
  // BEFORE generation makes every concurrent turn visible to the next check —
  // overshoot shrinks to the check→reserve window (ms). On success the row is
  // settled with the actual token counts; on failure it is released (failed
  // turns never billed here). A process crash leaves ≤1 conservative unit.
  // SANDBOX: playground turns skip the reservation entirely — the billing
  // ledger stays clean of test rows (no quota consumption, nothing to settle).
  const reservation = isSandbox
    ? null
    : await db.usageRecord.create({
        data: { orgId, agentId, operation: "CHAT", billableUnits: 1 },
      });
  let settled = false;
  const settleReservation = async (actual?: { inputTokens: number; outputTokens: number }) => {
    if (settled || !reservation) return;
    settled = true;
    try {
      if (actual) {
        await db.usageRecord.update({
          where: { id: reservation.id },
          data: {
            inputTokens: actual.inputTokens,
            outputTokens: actual.outputTokens,
            providerCost: estimateCost(actual.inputTokens, actual.outputTokens),
          },
        });
      } else {
        await db.usageRecord.delete({ where: { id: reservation.id } });
      }
    } catch {
      /* reservation already gone — conservative either way */
    }
  };

  let conversation = params.conversationId
    ? await db.conversation.findFirst({ where: { id: params.conversationId, orgId } })
    : null;
  if (!conversation) {
    const convData = {
      orgId,
      agentId,
      channel,
      visitorId: params.visitorId ?? null,
      sessionTokenHash: params.sessionToken ? hashToken(params.sessionToken) : null,
      contactId: params.contactId ?? null,
      status: "AI_HANDLING",
      handlingMode: "AI",
    };
    try {
      conversation = await db.conversation.create({ data: convData });
      // Funnel truth (final-audit fix): a conversation row created here on a
      // LIVE channel (WIDGET fallback-create / API one-shots) marks
      // conversation_started — and possibly the org's first_live_conversation.
      // PLAYGROUND/WHATSAPP_SIM are filtered inside the helper; the isSandbox
      // short-circuit keeps the zero-analytics contract obvious at the source.
      if (!isSandbox) {
        await noteLiveConversationCreated({ orgId, agentId, conversationId: conversation.id, channel });
      }
    } catch (e) {
      // Unique collision on sessionTokenHash: the capability already exists on
      // a thread (concurrent fallback-creates with the same stale token). The
      // token IS the capability — whoever presents it may resume that thread.
      if (params.sessionToken) {
        conversation = await db.conversation.findFirst({
          where: { orgId, agentId, channel: "WIDGET", sessionTokenHash: hashToken(params.sessionToken) },
        });
      }
      if (!conversation) throw e;
    }
  }
  yield { type: "meta", conversationId: conversation.id };

  const releaseTurn = await acquireTurnLock(conversation.id);
  try {
    // Persist the visitor's message FIRST: suspending the AI must never mean
    // losing the customer's text on the exact threads a human is about to
    // answer (previously the HUMAN_HANDLING guard returned before the insert
    // and the message was silently dropped).
    //
    // ISSUE-126 (D38): WhatsApp turns may be RE-EXECUTED by the job queue (a
    // crash between this insert and generation, or a delivery replay) —
    // find-or-create by providerMessageId keeps the row unique WITHOUT
    // failing the retry: the earlier attempt's partial work is resumed, not
    // duplicated. Widget/playground/API turns carry no provider id — the
    // plain create path is byte-for-byte the previous behavior.
    let visitorMsg = params.waMessageId
      ? await db.message.findFirst({ where: { providerMessageId: params.waMessageId } })
      : null;
    if (visitorMsg && visitorMsg.conversationId !== conversation.id) {
      // Redelivered turn whose message row lives on another thread — the
      // only reachable source is a cascade race during retention. Continue
      // on the thread that OWNS the message so the reply cannot strand.
      // (Non-streaming WhatsApp turns: the pre-lock meta event is not
      // consumed by the caller; widget turns never enter this branch.)
      const owner = await db.conversation.findFirst({
        where: { id: visitorMsg.conversationId, orgId },
      });
      if (owner) conversation = owner;
    }
    if (!visitorMsg) {
      visitorMsg = await db.message.create({
        data: {
          conversationId: conversation.id, orgId, senderType: "VISITOR", content: message,
          deliveryStatus: "SENT", providerMessageId: params.waMessageId ?? null,
          meta: JSON.stringify({ simulation: channel === "WHATSAPP_SIM" }),
        },
      });
    }
    // Inbound activity must reorder the thread in the inbox even when the AI
    // never replies (human-handling / provider-failure paths used to leave it stale).
    await db.conversation.update({ where: { id: conversation.id }, data: { lastMessageAt: new Date() } });

    // In-lock suspension re-read (audit r5): the pre-lock row may be stale —
    // while this turn queued on the turn lock, a parallel turn can escalate
    // the thread or staff can take it over. The §12 suspension check must see
    // the state as of lock acquisition, not as of queue entry, or a queued
    // turn runs a full billed LLM reply on a thread the visitor was already
    // told a human now owns (streamed replies persist — see the re-read below).
    const live =
      (await db.conversation.findUnique({
        where: { id: conversation.id },
        select: { status: true, handlingMode: true },
      })) ?? conversation;

    // A resolved AI-handled thread reopens when the visitor writes again — the
    // conversation continues instead of the AI answering "under" a RESOLVED row.
    // Human-handled / escalated threads stay suspended (checked below).
    if (live.status === "RESOLVED" && live.handlingMode === "AI") {
      conversation = await db.conversation.update({
        where: { id: conversation.id },
        data: { status: "AI_HANDLING" },
      });
    }

    // Human owns this conversation → AI stays suspended (spec §12). An
    // ESCALATED conversation is also waiting for a human — the visitor was
    // already told a teammate will join, so the AI must not keep answering
    // underneath it (resume-ai resets both fields when staff hands it back).
    if (live.handlingMode === "HUMAN" || live.status === "ESCALATED") {
      yield { type: "error", code: "HUMAN_HANDLING", message: "المحادثة يديرها أحد موظفينا الآن." };
      return;
    }

    // Org row (ISSUE-127 C2): loaded BEFORE the business-hours gate — the gate
    // needs org.timezone to decide whether this turn reaches retrieval at all;
    // the AI-turn path below reuses the same row (name/description).
    const org = await db.organization.findUnique({ where: { id: orgId } });

    // ── Business-hours gate (ISSUE-127 C2) ──
    // A clinic's AI must not confidently answer at 3am. When the agent's
    // business hours are enabled and "now" (org timezone) falls outside every
    // window scheduled for this local moment — including yesterday's overnight
    // spill — the AI turn is REPLACED by the away flow: one AI-role message
    // with the configured awayMessage (or the localized default, picked by
    // detected conversation language like every other engine system string),
    // then done. The visitor's message and the conversation were already
    // persisted above (ingest is NEVER gated — first contact outside hours
    // still creates the thread and stores the customer text for the morning
    // shift). The away turn consumes NO quota (the pre-generation reservation
    // is released by the finally below), runs NO RAG retrieval, writes NO
    // analytics and can NEVER escalate — parseDirectives is never reached.
    // Deliberately NOT gated: PLAYGROUND (isSandbox — a testing surface must
    // always exercise the model), human replies/notes/takeover (they never
    // pass through the engine) and widget config. parseBusinessHours returns
    // null for "{}"/corrupted rows → fail-open (always-on).
    const hours = parseBusinessHours(agent.businessHours);
    if (
      !isSandbox &&
      hours?.enabled &&
      !isWithinBusinessHours(hours, new Date(), org?.timezone ?? DEFAULT_TZ)
    ) {
      const lang = detectLanguage(message);
      const awayText = hours.awayMessage?.trim() || DEFAULT_AWAY_MESSAGE[lang === "en" ? 1 : 0];
      const awayMsg = await db.message.create({
        data: {
          conversationId: conversation.id, orgId, senderType: "AI", content: awayText,
          deliveryStatus: "SENT",
          meta: JSON.stringify({ away: true } satisfies MessageMeta),
        },
      });
      await db.conversation.update({ where: { id: conversation.id }, data: { lastMessageAt: new Date() } });
      yield { type: "delta", text: awayText };
      yield {
        type: "done", messageId: awayMsg.id, createdAt: awayMsg.createdAt.toISOString(),
        conversationId: conversation.id, usage: { inputTokens: 0, outputTokens: 0 },
      };
      return;
    }

    // minScore follows retrieve()'s BM25 default (0.3): filters common-term
    // noise while passing any rare/intersecting term match (ISSUE-121).
    const retrieved = await retrieve(orgId, agentId, message, 6);
    const citations = citationsOf(retrieved);
    yield { type: "meta", conversationId: conversation.id, sources: citations };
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

    const scrub = createDirectiveScrubber();
    let visible = ""; // exactly what the visitor received — persisted verbatim

    // ── Custom AI actions (webhook integrations) ──
    // Fired for THIS turn, before generation, so results can steer the reply.
    // Entirely best-effort: runCustomActions itself never throws, and this
    // belt-and-suspenders catch guarantees the chat continues even if it did.
    // SANDBOX: a playground test must never fire the org's configured webhook
    // endpoints (real outbound HTTP with real payloads) — custom actions only
    // run on live channels.
    let actionSystemMessage: string | null = null;
    if (!isSandbox) {
      try {
        actionSystemMessage = await runCustomActions(agentDto.actions, message);
      } catch (e) {
        logError("[chat-engine] custom action execution error", { err: e });
      }
    }

    // Turn-scoped injection: the "[ACTION RESULTS]" note is appended as the
    // LAST history entry — immediately before the new user message the model
    // sees next. R3 (SEC-3): it rides as a USER-role message — the payload is
    // EXTERNAL endpoint output (data), and an assistant-role entry made the
    // model treat it as its own prior statement (injection-weight trust).
    // Built fresh per turn, never persisted, silently absent when nothing ran.
    const llmHistory = actionSystemMessage
      ? [...hist, { role: "user" as const, content: actionSystemMessage }]
      : hist;

    for await (const ev of runAgentTurn({
      agent: agentDto,
      orgName: org?.name ?? "",
      businessDescription: org?.description ?? null,
      history: llmHistory,
      userMessage: message,
      lang: lang === "en" ? "en" : "ar",
      retrieved,
      stream: streamed,
    })) {
      if (ev.type === "done") {
        full = ev.text ?? "";
        usage = ev.usage ?? usage;
      } else if (ev.type === "delta") {
        const out = scrub.feed(ev.text ?? "");
        if (out) {
          visible += out;
          yield { type: "delta", text: out };
        }
      } else if (ev.type === "error") {
        failed = true;
        yield ev;
        // Audit r2 (FN-6): a mid-stream provider failure must not erase what
        // the visitor already saw live — persist the partial reply (delivery
        // FAILED) before the SYSTEM row, so the next poll/reload matches the
        // widget instead of silently dropping the visible turn.
        if (visible.trim()) {
          await db.message.create({
            data: { conversationId: conversation.id, orgId, senderType: "AI", content: visible, deliveryStatus: "FAILED" },
          });
        }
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

    // End of stream: flush whatever the scrubber held back so the visitor and
    // the persisted row see identical text.
    const tail = scrub.flush();
    if (tail) {
      visible += tail;
      yield { type: "delta", text: tail };
    }

    const { lead: parsedLead, appointment, escalate, escalateReason } = parseDirectives(full);
    // ISSUE-125: the model's handoff cause for THIS reply as the raw,
    // language-independent key. Stamped on the AI message meta below (the
    // knowledge-gap mining surface) and reused by the escalation transition.
    // Computed whenever the directive was emitted — sandbox included: the
    // flag describes the reply itself, and PLAYGROUND threads are excluded at
    // query time like every other live metric.
    const reasonKey = escalate
      ? escalateReason && ESCALATION_LABELS[escalateReason]
        ? escalateReason
        : ESCALATION_REASONS.CUSTOMER_REQUEST
      : undefined;
    const actions: AgentActions = agentDto.actions ?? {};

    // Anti-fabrication: only honor [[LEAD]] whose captured fields were actually
    // provided by the visitor. A visitor typing «ماذا يعني [[LEAD]] توم |
    // 0500000000؟» can get the token echoed by the model — that must not
    // fabricate a CRM record with attacker-chosen PII.
    let lead = parsedLead;
    if (lead && actions.captureLead) {
      const digits = (s: string) => (s.match(/\d/g) ?? []).join("");
      const visitorCorpus = [message, ...history.filter((m) => m.senderType === "VISITOR").map((m) => m.content)].join("\n");
      const corpusDigits = digits(visitorCorpus);
      const phoneOk = !!lead.phone && digits(lead.phone).length >= 7 && corpusDigits.includes(digits(lead.phone));
      const nameOk = !!lead.name && lead.name.length >= 2 && visitorCorpus.includes(lead.name);
      if (!phoneOk && !nameOk) lead = undefined;
    }

    // Re-read state after the (up to 60 s) generation window: staff may have
    // taken over / escalated / resolved the thread mid-turn. An unstreamed
    // reply is dropped entirely (nothing was delivered); a streamed one is
    // persisted because the visitor already received it live.
    const fresh = await db.conversation.findUnique({
      where: { id: conversation.id },
      select: { handlingMode: true, status: true },
    });
    const humanTookOver =
      !fresh || fresh.handlingMode === "HUMAN" || fresh.status === "ESCALATED" || fresh.status === "RESOLVED";
    if (humanTookOver && !streamed) {
      yield { type: "error", code: "HUMAN_HANDLING", message: "المحادثة يديرها أحد موظفينا الآن." };
      return;
    }

    // Directive-only replies have no visitor-facing text — persist nothing
    // rather than raw machine tokens (the action flows add their own rows).
    let aiMsgId: string | undefined;
    let aiMsgAt: string | undefined;
    if (visible) {
      const aiMsg = await db.message.create({
        data: {
          conversationId: conversation.id, orgId, senderType: "AI", content: visible,
          deliveryStatus: "SENT",
          meta: JSON.stringify({
            citations, tokens: usage.outputTokens,
            escalationReason: reasonKey,
          } satisfies MessageMeta),
        },
      });
      aiMsgId = aiMsg.id;
      aiMsgAt = aiMsg.createdAt.toISOString();
      await db.conversation.update({ where: { id: conversation.id }, data: { lastMessageAt: new Date() } });
    }

    // Settle the usage reservation with the actual token counts (billable unit
    // stays 1 — reserved before generation; the finally below releases it on
    // any failure path that never reaches this line).
    await settleReservation({ inputTokens: usage.inputTokens, outputTokens: usage.outputTokens });
    if (aiMsgId && !isSandbox) {
      await db.analyticsEvent.create({ data: { orgId, agentId, eventType: "message_sent", entityRef: aiMsgId } });
      // Funnel event (ISSUE-110 phase 7): the org's first CITED live answer —
      // the "grounded answer" step of the product journey. Citations-only:
      // an answer without [1..n] grounding is not the product promise.
      if (citations.length > 0 && (await isFirstOccurrence(orgId, "first_grounded_answer"))) {
        await db.analyticsEvent.create({ data: { orgId, agentId, eventType: "first_grounded_answer", entityRef: aiMsgId } });
      }
    }

    // ── Deterministic business actions (audited) ──
    // SANDBOX: suppressed entirely — a test turn must not create CRM rows,
    // flip thread state, notify staff or fire webhooks. The directives are
    // still parsed + scrubbed above so the panel sees identical text.
    if (lead && actions.captureLead && !isSandbox) {
      // One lead per conversation — the model may re-emit [[LEAD]] on later turns.
      const existingLead = await db.lead.findFirst({ where: { conversationId: conversation.id } });
      if (!existingLead) {
        // Audit r2 (DB-7): (orgId, phone) unique arbitrates concurrent captures
        // for the same number — the loser adopts the winner's contact row.
        let contact: { id: string } | null = null;
        if (!conversation.contactId) {
          try {
            contact = await db.contact.create({ data: { orgId, name: lead.name ?? "عميل محتمل", phone: lead.phone ?? null, channel, visitorId: params.visitorId ?? null } });
          } catch (err) {
            if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002" && lead.phone) {
              contact = await db.contact.findFirst({ where: { orgId, phone: lead.phone }, select: { id: true } });
            } else {
              throw err;
            }
          }
        }
        // ARCH-02 (audit): capture the created row — the webhook payload used
        // to pass the CONVERSATION id as leadId, so consumers keyed records to
        // a nonexistent lead.
        const createdLead = await db.lead.create({
          data: {
            orgId, contactId: conversation.contactId ?? contact?.id ?? null, conversationId: conversation.id,
            name: lead.name ?? "عميل محتمل", phone: lead.phone ?? null, interest: message.slice(0, 120), status: "NEW", source: channel,
          },
        });
        if (contact) {
          await db.conversation.update({ where: { id: conversation.id }, data: { contactId: contact.id } });
          // Keep the in-memory row in sync — the appointment block below would
          // otherwise create a second contact for the same conversation.
          conversation.contactId = contact.id;
        }
        await db.analyticsEvent.create({ data: { orgId, agentId, eventType: "lead_created", entityRef: conversation.id } });
        await audit({ orgId, actorType: "SYSTEM", action: AUDIT_ACTIONS.LEAD_CREATE, resourceRef: conversation.id, metadata: { channel } });
        createNotifications(orgId, [{ type: "LEAD", title: `عميل محتمل جديد: ${lead.name ?? "بدون اسم"}`, body: lead.phone ?? undefined, resourceRef: conversation.id }]);
        emitWebhooks(orgId, "lead.created", { leadId: createdLead.id, name: createdLead.name, phone: createdLead.phone, conversationId: conversation.id, source: channel });
        yield { type: "action", action: "lead_created" };
      }
    }

    if (appointment && actions.appointmentBooking && validAppointmentSlot(appointment.date, appointment.time) && !isSandbox) {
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
      if (contact) {
        await db.conversation.update({ where: { id: conversation.id }, data: { contactId: contact.id } });
        conversation.contactId = contact.id;
      }
      await db.analyticsEvent.create({ data: { orgId, agentId, eventType: "appointment_requested", entityRef: conversation.id } });
      await audit({ orgId, actorType: "SYSTEM", action: AUDIT_ACTIONS.APPOINTMENT_CREATE, resourceRef: conversation.id });
      createNotifications(orgId, [{ type: "APPOINTMENT", title: `طلب موعد جديد: ${appointment.service.slice(0, 60)}`, body: `${appointment.date} ${appointment.time}`, resourceRef: conversation.id }]);
      emitWebhooks(orgId, "appointment.created", { conversationId: conversation.id, service: appointment.service, date: appointment.date, time: appointment.time });
      yield { type: "action", action: "appointment_created" };
    }

    if (escalate && !isSandbox) {
      // Conditional transition — a human who took over mid-turn must never be
      // clobbered back to ESCALATED by an in-flight machine reply.
      // reasonKey was resolved right after parseDirectives (ISSUE-125) — the
      // AI message meta already carries it.
      const [arLabel, enLabel] = ESCALATION_LABELS[reasonKey!];
      const esc = await db.conversation.updateMany({
        where: { id: conversation.id, handlingMode: "AI", status: { not: "ESCALATED" } },
        data: { status: "ESCALATED", escalationReason: lang === "en" ? enLabel : arLabel },
      });
      if (esc.count > 0) {
        await db.message.create({
          data: {
            conversationId: conversation.id, orgId, senderType: "SYSTEM",
            content: lang === "en" ? "Conversation transferred to the team — a teammate will join shortly." : "تم تحويل المحادثة لموظف — بانتظار انضمام أحد أعضاء الفريق",
          },
        });
        await db.analyticsEvent.create({ data: { orgId, agentId, eventType: "escalated", entityRef: conversation.id } });
        // Funnel event (ISSUE-110 phase 7): AI-initiated handoff request —
        // pairs with the pre-existing `escalated` engine event and the
        // handoff_accepted / handoff_completed steps recorded on the
        // takeover/resolve routes.
        await emitAnalyticsEvent({ orgId, agentId, eventType: "handoff_requested", entityRef: conversation.id, metadata: { reason: reasonKey } });
        createNotifications(orgId, [{ type: "ESCALATION", title: "محادثة تحتاج تدخل فريق البشر", body: arLabel, resourceRef: conversation.id }]);
        emitWebhooks(orgId, "conversation.escalated", { conversationId: conversation.id, reason: reasonKey });
        yield { type: "action", action: "escalated" };
      }
    }

    yield { type: "done", messageId: aiMsgId, createdAt: aiMsgAt, conversationId: conversation.id, usage: { inputTokens: usage.inputTokens, outputTokens: usage.outputTokens } };
  } finally {
    releaseTurn();
    // Catch-all: every early return (human-handling, provider failure, empty
    // reply, consumer abort) lands here — release the reservation unless the
    // success path already settled it.
    await settleReservation();
  }
}

// ISSUE-087 mechanical split: SSE bridging, WhatsApp thread resolution and
// custom AI actions moved to dedicated modules — these re-exports keep every
// import site (routes + tests) compiling unchanged.
export { sseStream } from "./sse";
export { resolveWhatsAppConversation } from "./whatsapp-thread";
export { runCustomActions, type CustomAction } from "./custom-actions";
