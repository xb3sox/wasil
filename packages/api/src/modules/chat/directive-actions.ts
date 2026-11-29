/**
 * Server-side effects of the directives in one stored assistant message
 * (issue #57). Runs inside the AI-turn transaction that stored the message
 * (`withAiTurnGuard`, conversation row locked), so the effects commit with
 * the message or not at all and happen once per assistant message: the
 * appointment is unique per source message, the lead is one per
 * conversation (updated, never duplicated), and escalation only moves an
 * `active` conversation.
 *
 * Only the MODEL's final output is parsed. Visitor text is never parsed, and
 * lead fields the visitor did not actually write are dropped, so a visitor
 * (or a document) cannot make the model mint a CRM record with invented PII.
 */
import { and, eq } from "@workspace/db";
import {
  contact,
  conversation,
  message,
  notification,
} from "@workspace/db/schema";

import { createAppointmentFromDirective } from "../appointments/service";
import { transitionConversation } from "../escalation/handoff";
import { captureLeadFromDirective } from "../leads/service";
import {
  extractEmailCandidates,
  extractPhoneCandidates,
  toAsciiDigits,
} from "./directives";

import type { AuditTx } from "../audit/service";
import type { LeadDirective, ParsedDirectives } from "./directives";

export interface DirectiveOutcome {
  leadId?: string;
  appointmentRequestId?: string;
  escalated?: boolean;
  escalationReason?: string;
  /** Playground turns parse directives but never act on them. */
  simulated?: boolean;
}

const digitsOf = (value: string) => value.replace(/\D/g, "");

/**
 * Keeps only lead fields the visitor actually wrote. Phone and email must
 * match a complete number / address from the visitor's messages, and the
 * visitor's own value is what gets stored (never the model's rewrite).
 */
export function leadFieldsFromVisitor(
  lead: LeadDirective,
  visitorText: string,
): LeadDirective {
  const kept: LeadDirective = {};
  if (
    lead.name &&
    lead.name.length >= 2 &&
    toAsciiDigits(visitorText).toLowerCase().includes(lead.name.toLowerCase())
  ) {
    kept.name = lead.name;
  }
  if (lead.phone) {
    const leadDigits = digitsOf(lead.phone);
    // Same trailing 9 digits: "+966501234567" matches a typed "0501234567".
    const candidates = extractPhoneCandidates(visitorText);
    kept.phone =
      candidates.find((candidate) => digitsOf(candidate) === leadDigits) ??
      candidates.find((candidate) => {
        const digits = digitsOf(candidate);
        const n = Math.min(9, digits.length, leadDigits.length);
        return n >= 7 && digits.slice(-n) === leadDigits.slice(-n);
      });
    if (!kept.phone) delete kept.phone;
  }
  if (lead.email && extractEmailCandidates(visitorText).includes(lead.email)) {
    kept.email = lead.email;
  }
  return kept;
}

export async function applyChatDirectives(
  tx: AuditTx,
  input: {
    workspaceId: string;
    agentId: string;
    conversationId: string;
    /** The stored assistant message carrying the directives. */
    messageId: string;
    channel: string;
    timeZone: string;
    parsed: ParsedDirectives;
    /** Everything the visitor wrote in the history the model saw. */
    visitorText: string;
    /** Latest visitor message (lead interest). */
    latestVisitorMessage: string;
  },
): Promise<DirectiveOutcome | null> {
  const { parsed } = input;
  if (!parsed.lead && !parsed.appointment && !parsed.escalate) return null;

  // Durable per-message marker: a message whose directives were applied
  // carries `metadata.directives`; a replay is a no-op even if the
  // conversation state changed since (e.g. staff resumed the AI).
  const [stored] = await tx
    .select({ metadata: message.metadata })
    .from(message)
    .where(
      and(
        eq(message.id, input.messageId),
        eq(message.conversationId, input.conversationId),
      ),
    )
    .limit(1)
    .for("update");
  if (!stored || stored.metadata?.directives) return null;
  const markApplied = async (outcome: DirectiveOutcome) => {
    await tx
      .update(message)
      .set({ metadata: { ...stored.metadata, directives: outcome } })
      .where(eq(message.id, input.messageId));
    return outcome;
  };
  if (input.channel === "playground") return markApplied({ simulated: true });

  const [conv] = await tx
    .select({
      visitorId: conversation.visitorId,
      channel: conversation.channel,
      status: conversation.status,
      contactId: conversation.contactId,
      contactPhone: contact.phone,
    })
    .from(conversation)
    .leftJoin(
      contact,
      and(
        eq(contact.id, conversation.contactId),
        eq(contact.workspaceId, input.workspaceId),
      ),
    )
    .where(
      and(
        eq(conversation.id, input.conversationId),
        eq(conversation.workspaceId, input.workspaceId),
      ),
    )
    .limit(1);
  if (!conv) return null;

  const outcome: DirectiveOutcome = {};
  let contactId = conv.contactId;

  if (parsed.lead) {
    const fields = leadFieldsFromVisitor(parsed.lead, input.visitorText);
    // WhatsApp: the sender's number is the contact's verified phone.
    if (conv.channel === "whatsapp" && conv.contactPhone) {
      fields.phone = conv.contactPhone;
    }
    if (fields.name || fields.phone || fields.email) {
      const { leadId } = await captureLeadFromDirective(tx, {
        workspaceId: input.workspaceId,
        agentId: input.agentId,
        conversationId: input.conversationId,
        visitorId: conv.visitorId,
        channel: conv.channel,
        lead: fields,
        interest: input.latestVisitorMessage,
        sourceMessageId: input.messageId,
      });
      outcome.leadId = leadId;
      const [linked] = await tx
        .select({ contactId: conversation.contactId })
        .from(conversation)
        .where(
          and(
            eq(conversation.id, input.conversationId),
            eq(conversation.workspaceId, input.workspaceId),
          ),
        )
        .limit(1);
      contactId = linked?.contactId ?? contactId;
    }
  }

  if (parsed.appointment) {
    const id = await createAppointmentFromDirective(tx, {
      workspaceId: input.workspaceId,
      agentId: input.agentId,
      conversationId: input.conversationId,
      contactId,
      sourceMessageId: input.messageId,
      timeZone: input.timeZone,
      appointment: parsed.appointment,
    });
    if (id) outcome.appointmentRequestId = id;
  }

  if (parsed.escalate && conv.status === "active") {
    const reason = `model:${parsed.escalate.reason.toLowerCase()}`;
    await transitionConversation(
      {
        workspaceId: input.workspaceId,
        conversationId: input.conversationId,
        event: "escalate",
        actor: { type: "system" },
        reason,
      },
      tx,
    );
    await tx.insert(notification).values({
      workspaceId: input.workspaceId,
      type: "escalation",
      title: "A conversation needs a teammate",
      body: `Reason: ${reason}`,
      resourceRef: input.conversationId,
    });
    outcome.escalated = true;
    outcome.escalationReason = reason;
  }

  return markApplied(outcome);
}
