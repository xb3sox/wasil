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
 * Appointment fields are grounded the same way (`appointmentFromVisitor`).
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
  isBlankReply,
  isPromptExampleValue,
  parseDirectives,
  toAsciiDigits,
} from "./directives";

import type { AuditTx } from "../audit/service";
import type {
  AppointmentDirective,
  DirectiveAcknowledgements,
  LeadDirective,
  ParsedDirectives,
} from "./directives";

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

/** Lowercase, ASCII digits, Arabic letter variants folded, punctuation as spaces. */
function normalizeForMatch(value: string): string {
  return toAsciiDigits(value.normalize("NFKC"))
    .toLowerCase()
    .replace(/[ً-ْٰـ]/g, "") // harakat, tatweel
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/** Word form for service matching: Arabic "ال" and English plural "s" dropped. */
function wordStem(word: string): string {
  if (word.startsWith("ال") && word.length > 3) return word.slice(2);
  if (/^[a-z]{4,}s$/.test(word)) return word.slice(0, -1);
  return word;
}

/** Stemmed words of `text`, in order. */
function stemmedWords(text: string): string[] {
  return normalizeForMatch(text).split(" ").filter(Boolean).map(wordStem);
}

/** `needle` occurs as a contiguous run of words in `haystack`. */
function containsWordRun(haystack: string[], needle: string[]): boolean {
  if (needle.length === 0) return false;
  for (let i = 0; i + needle.length <= haystack.length; i++) {
    if (needle.every((word, j) => haystack[i + j] === word)) return true;
  }
  return false;
}

/** `now` plus 12 calendar months (29 February clamps to the 28th). */
function twelveMonthsAfter(now: Date): Date {
  const year = now.getUTCFullYear() + 1;
  const month = now.getUTCMonth();
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const limit = new Date(now);
  limit.setUTCFullYear(year, month, Math.min(now.getUTCDate(), lastDay));
  return limit;
}

/** Wall-clock date (as a UTC day number) and hour/minute of `at` in `timeZone`. */
function localParts(at: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).formatToParts(at);
  const get = (type: string) =>
    Number(parts.find((p) => p.type === type)?.value ?? "0");
  return {
    day: Date.UTC(get("year"), get("month") - 1, get("day")) / 86_400_000,
    hour: get("hour") % 24,
    minute: get("minute"),
  };
}

// Relative days the visitor may name, longest phrases first (normalised).
const RELATIVE_DAYS: Array<[RegExp, number]> = [
  [/(?<= )(day after tomorrow|بعد بكره|بعد بكرا|بعد غد|بعد الغد)(?= )/g, 2],
  [/(?<= )(tomorrow|بكره|بكرا|باكر|غدا)(?= )/g, 1],
  [/(?<= )(today|tonight|اليوم|الليله)(?= )/g, 0],
];

/**
 * The model's ISO time contradicts what the visitor wrote: the one relative
 * day the visitor named ("tomorrow", "بكرة", "today") is not the ISO's local
 * date, or the one clock time ("5pm", "9:30 am", "17:30") is not its local
 * time. A message naming several days or times is not checked.
 */
function contradictsVisitor(
  at: Date,
  message: string,
  now: Date,
  timeZone: string,
): boolean {
  const iso = localParts(at, timeZone);
  let text = ` ${normalizeForMatch(message)} `;
  const named = new Set<number>();
  for (const [re, offset] of RELATIVE_DAYS) {
    // Longest phrases first: "day after tomorrow" is not also "tomorrow".
    if (text.search(re) >= 0) named.add(offset);
    text = text.replace(re, "_");
  }
  const [day] = [...named];
  if (named.size === 1 && iso.day - localParts(now, timeZone).day !== day) {
    return true;
  }
  const digits = toAsciiDigits(message);
  // am/pm in English ("5pm", "9:30 a.m.") or Arabic ("٥:٣٠ م", "5 صباحا").
  const halfDay = [
    ...digits.matchAll(
      /(?<![\d:])(\d{1,2})(?::(\d{2}))?\s*(?:([ap])\.?\s?m\b|(صباحا|مساء|ص|م)(?!\p{L}))/giu,
    ),
  ];
  const clock = [
    ...digits.matchAll(
      /(?<![\d:])([01]?\d|2[0-3]):([0-5]\d)(?![\d:])(?!\s*(?:[ap]\.?\s?m\b|(?:صباحا|مساء|ص|م)(?!\p{L})))/giu,
    ),
  ];
  // Only one clock time in the message (either format) is checked.
  if (halfDay.length + clock.length !== 1) return false;
  if (halfDay.length === 1) {
    const [, h, m, en, ar] = halfDay[0]!;
    const pm = en ? en.toLowerCase() === "p" : ar!.startsWith("م");
    const hour = (Number(h) % 12) + (pm ? 12 : 0);
    return iso.hour !== hour || iso.minute !== Number(m ?? 0);
  }
  // "17:30" and "00:30" are exact; "5:30" may be morning or afternoon.
  const h = Number(clock[0]![1]);
  const m = Number(clock[0]![2]);
  const hourMatches =
    iso.hour === h || (h >= 1 && h < 12 && iso.hour === h + 12);
  return !hourMatches || iso.minute !== m;
}

/**
 * Appointment grounding (issue #201). This is the one place the rule lives;
 * it mirrors `leadFieldsFromVisitor`: the model may only pass on what the
 * visitor (or the business) actually said.
 *
 * - `requestedTimeText`: the model's words are kept only when they occur
 *   within one line of the visitor's recent messages (`visitorText`, the
 *   same window the lead check uses; case, digits and Arabic letter
 *   variants are normalised).
 *   Otherwise, or when the model sent none, the visitor's latest message
 *   (trimmed, max 200 chars) is stored instead, so staff read the visitor's
 *   own request, never a paraphrase or a copied example.
 * - `service`: kept only when its words occur, in order, within ONE line of
 *   the visitor's messages or of `knowledgeText` (the agent's instructions
 *   plus the retrieved sources the model saw this turn, one per line), never
 *   stitched across lines or sources; case, digits, Arabic letter variants,
 *   the Arabic article and English plural "s" are normalised. Directive
 *   turns usually retrieve nothing, so in practice this is the visitor's
 *   words or the agent's instructions; otherwise the service is null.
 * - `requestedAt`: kept only when it is after `now` (the workspace clock the
 *   prompt was given) and at most 12 calendar months ahead; otherwise null,
 *   with the free text kept. It is also null when it contradicts the
 *   visitor's latest message (the one relative day it names, such as
 *   "tomorrow" / "بكرة" / "today", on another local date, or the one clock
 *   time, such as "5pm" or "17:30", at another time; a message naming
 *   several days or times is not checked); then the model's reading of the time is
 *   not trusted at all and the time text is the visitor's latest message.
 *   Staff confirm every request either way.
 * - Any prompt example value or `<placeholder>` in any field is rejected.
 */
export function appointmentFromVisitor(
  appt: AppointmentDirective,
  context: {
    visitorText: string;
    latestVisitorMessage: string;
    knowledgeText: string;
    now: Date;
    /** Workspace time zone (relative days and clock times are local). */
    timeZone: string;
  },
): AppointmentDirective {
  const latest = context.latestVisitorMessage.trim().slice(0, 200) || undefined;
  // Within ONE visitor message line: never stitched across messages.
  const visitorLines = context.visitorText
    .split("\n")
    .map((line) => ` ${normalizeForMatch(line)} `);
  const occursInVisitorText = (value: string) => {
    const needle = normalizeForMatch(value);
    return (
      needle.length > 0 &&
      visitorLines.some((line) => line.includes(` ${needle} `))
    );
  };

  const modelText = appt.requestedTimeText;
  const requestedTimeText =
    modelText &&
    !isPromptExampleValue(modelText) &&
    occursInVisitorText(modelText)
      ? modelText
      : latest;

  let service: string | undefined;
  if (appt.service && !isPromptExampleValue(appt.service)) {
    // The service's words, in order, within ONE line of the visitor's
    // messages or the knowledge, never stitched across lines or sources.
    const words = stemmedWords(appt.service);
    const lines = [context.visitorText, context.knowledgeText]
      .join("\n")
      .split("\n");
    if (lines.some((line) => containsWordRun(stemmedWords(line), words))) {
      service = appt.service;
    }
  }

  const at = appt.requestedAt;
  const contradicts =
    at !== null &&
    contradictsVisitor(
      at,
      context.latestVisitorMessage,
      context.now,
      context.timeZone,
    );
  const requestedAt =
    at &&
    !contradicts &&
    at > context.now &&
    at <= twelveMonthsAfter(context.now)
      ? at
      : null;

  return {
    service,
    requestedAt,
    requestedTimeText: contradicts ? latest : requestedTimeText,
    notes: isPromptExampleValue(appt.notes) ? undefined : appt.notes,
  };
}

/**
 * Directive-only replies (issue #200). When the model's reply has no
 * readable text once directives are stripped, the visitor gets a short
 * deterministic acknowledgement of what was done instead of an empty
 * message. A handoff takes priority (the "a teammate will reply" notice
 * alone); otherwise lead then appointment are joined; a reply whose directives carried nothing
 * usable (malformed token, lead fields the visitor never wrote) gets the
 * generic one. Returns null when the reply has readable text, or when the
 * model sent nothing at all.
 *
 * Language: the strings are resolved by the caller, in the agent's
 * configured `branding.language`, else the request locale, else the
 * platform default locale.
 *
 * The directive stream transform calls it once per generation; the gateway
 * reports what was streamed and `executeGroundedChatTurn` stores exactly
 * that, so stream and storage never differ.
 */
export function createBlankReplyResolver(context: {
  acknowledgements: DirectiveAcknowledgements;
  visitorText: string;
  channel: string;
}): (rawModelText: string) => string | null {
  const acks = context.acknowledgements;
  return (raw) => {
    if (isBlankReply(raw)) return null;
    const parsed = parseDirectives(raw, { timeZone: "UTC" });
    if (!isBlankReply(parsed.visible)) return null;
    // A handoff wins: the teammate who replies takes it from there.
    if (parsed.escalate) return acks.escalate;
    const parts: string[] = [];
    if (parsed.lead) {
      const fields = leadFieldsFromVisitor(parsed.lead, context.visitorText);
      // WhatsApp leads always carry the sender's verified number.
      if (
        fields.name ||
        fields.phone ||
        fields.email ||
        context.channel === "whatsapp"
      ) {
        parts.push(acks.lead);
      }
    }
    if (parsed.appointment) parts.push(acks.appointment);
    return parts.length > 0 ? parts.join(" ") : acks.generic;
  };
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
    /** Latest visitor message (lead interest, appointment request text). */
    latestVisitorMessage: string;
    /** Agent instructions + retrieved sources (appointment service check). */
    knowledgeText: string;
    /** The workspace clock the prompt was built with. */
    now: Date;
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
      appointment: appointmentFromVisitor(parsed.appointment, {
        visitorText: input.visitorText,
        latestVisitorMessage: input.latestVisitorMessage,
        knowledgeText: input.knowledgeText,
        now: input.now,
        timeZone: input.timeZone,
      }),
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
