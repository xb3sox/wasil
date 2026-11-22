import "server-only";
import { db } from "@/lib/db";
import { detectLanguage } from "./ai";
import { isValidEmoji } from "@/lib/sanitize";
import type { MessageMeta } from "@/lib/types";

/**
 * ISSUE-127 C3 (2026-11-22) — in-thread CSAT state machine (WhatsApp + widget
 * parity).
 *
 * The embedded widget carries a DOM rate row, so its CSAT flows into
 * Message.rating. WhatsApp threads — the persona's MAIN channel — had zero
 * rating affordance, which made the analytics CSAT card under-count. This
 * module owns the WhatsApp-side state machine:
 *
 *   RESOLVED (WHATSAPP* transition)          next inbound (webhook)
 *   ┌──────────────────────────┐   bare 👍/👎   ┌──────────────────────────┐
 *   │ SYSTEM prompt row         │ ─────────────► │ rating on last AI reply   │
 *   │ meta { csat: PENDING }    │                │ + VISITOR emoji row       │
 *   └──────────────────────────┘                │ + SYSTEM thank-you row    │
 *            │ any other reply                   │ meta { csat: CAPTURED }   │
 *            └──────────────────────────────────►└──────────────────────────┘
 *                meta { csat: ANSWERED }           (normal turn handling
 *                                                 never runs for a rating)
 *
 * WHERE THE FLAG LIVES (documented choice — no schema change allowed):
 * Message.meta on the prompt row itself. Conversation has no generic JSON
 * column and none of its existing fields fits a "rating prompt pending"
 * state; the prompt row already has to exist (it IS the customer-visible
 * message), so its meta doubles as the flag at zero extra storage. The
 * PENDING state is matched via a `contains` substring on the exact
 * JSON.stringify output — the consuming writes rewrite `csat` to a terminal
 * value (CAPTURED / ANSWERED), so consumed prompts can never re-match.
 *
 * Prompt send: resolve route (the single RESOLVED-transition owner).
 * Prompt consume: WhatsApp webhook (the single WHATSAPP inbound owner) —
 * before thread resolution, because resolveWhatsAppConversation deliberately
 * skips RESOLVED threads and the prompt usually lives on one.
 *
 * Outbound delivery follows the platform's current contract: rows ARE the
 * send (the live Cloud API sender is the documented external blocker —
 * ISSUE-030), identical to every AI reply the engine persists.
 */

/** [ar, en] — tuple order matches the engine's system-string law
 * (ESCALATION_LABELS / DEFAULT_AWAY_MESSAGE: index 0 = ar, 1 = en). */
export const CSAT_PROMPT_TEXT: readonly [string, string] = [
  "كيف كانت تجربتك معنا؟ ردّ بإعجاب 👍 أو عدم إعجاب 👎",
  "How was your experience with us? Reply with a like 👍 or a dislike 👎",
];

/** [ar, en] — short, warm, matches the product's voice (شكرًا لتقييمك 🌟). */
export const CSAT_THANKS_TEXT: readonly [string, string] = [
  "شكرًا لتقييمك 🌟",
  "Thank you for your feedback! 🌟",
];

/** Exact JSON substring a PENDING prompt row carries in Message.meta — kept
 *  in lockstep with the stringify calls below (fixed key order, no spaces). */
const CSAT_PENDING_META = '"csat":"PENDING"';

/**
 * Bare-emoji rating match (isValidEmoji + EXACT match, per src/lib/sanitize):
 * trim → must be a single valid emoji → must be exactly 👍 or 👎. Skin-toned
 * variants (👍🏽) and emoji-plus-text ("👍 شكرًا") are real customer messages,
 * not ratings — they fall through to normal handling.
 */
export function isBareCsatThumb(text: string): "UP" | "DOWN" | null {
  const bare = text.trim();
  if (!isValidEmoji(bare)) return null;
  if (bare === "👍") return "UP";
  if (bare === "👎") return "DOWN";
  return null;
}

/** Language the prompt was rendered in — the thank-you reuses it (a bare 👍
 *  carries no script to detect). Degrades to ar on missing/corrupt meta. */
function promptLang(meta: string | null): "ar" | "en" {
  try {
    const parsed = JSON.parse(meta ?? "{}") as MessageMeta;
    return parsed.csatLang === "en" ? "en" : "ar";
  } catch {
    return "ar";
  }
}

/**
 * Resolve-transition hook (called by the resolve route ONLY when the thread
 * actually transitions to RESOLVED on a WHATSAPP* channel — never PLAYGROUND,
 * never WIDGET, whose DOM rate row already owns CSAT). Sends ONE localized
 * prompt: a still-PENDING prompt blocks a second one, so the same resolution
 * can never prompt twice. Language follows the engine's system-string law —
 * detectLanguage of the latest visitor text (mixed → ar, Arabic-first), with
 * the agent's defaultLanguage as the no-visitor fallback.
 */
export async function sendCsatPromptIfEligible(conv: {
  id: string;
  orgId: string;
  agentId: string;
}): Promise<void> {
  const pending = await db.message.findFirst({
    where: { conversationId: conv.id, meta: { contains: CSAT_PENDING_META } },
    select: { id: true },
  });
  if (pending) return; // one prompt per resolution — never re-prompt

  const lastVisitor = await db.message.findFirst({
    where: { conversationId: conv.id, senderType: "VISITOR" },
    orderBy: { createdAt: "desc" },
    select: { content: true },
  });
  const agent = await db.agent.findUnique({
    where: { id: conv.agentId },
    select: { defaultLanguage: true },
  });
  const lang: "ar" | "en" = lastVisitor
    ? detectLanguage(lastVisitor.content) === "en"
      ? "en"
      : "ar"
    : agent?.defaultLanguage === "en"
      ? "en"
      : "ar";

  // SYSTEM sender renders as the centered notice row (chat-bubble Marker
  // grammar) — the same distinct treatment the escalation notice uses.
  // lastMessageAt is deliberately untouched, mirroring the engine's
  // escalation SYSTEM row: a rating request must not reorder the inbox.
  await db.message.create({
    data: {
      conversationId: conv.id,
      orgId: conv.orgId,
      senderType: "SYSTEM",
      content: CSAT_PROMPT_TEXT[lang === "en" ? 1 : 0],
      meta: JSON.stringify({ csat: "PENDING", csatLang: lang } satisfies MessageMeta),
    },
  });
}

/**
 * Latest still-PENDING prompt across a contact's WHATSAPP* threads (org +
 * contact scoped via the message→conversation relation — never another
 * org's rows). Runs BEFORE thread resolution in the webhook: the prompt
 * usually lives on a RESOLVED thread that resolveWhatsAppConversation would
 * skip. Newest prompt row wins when a contact somehow holds several.
 */
export async function findPendingCsatPromptByContact(
  orgId: string,
  contactId: string,
): Promise<{ id: string; conversationId: string; meta: string | null } | null> {
  return db.message.findFirst({
    where: {
      senderType: "SYSTEM",
      meta: { contains: CSAT_PENDING_META },
      conversation: { orgId, contactId, channel: { in: ["WHATSAPP", "WHATSAPP_SIM"] } },
    },
    orderBy: { createdAt: "desc" },
    select: { id: true, conversationId: true, meta: true },
  });
}

/**
 * Bare-emoji inbound → full capture, in lieu of an AI turn:
 *  1. persist the customer's emoji as a VISITOR row (providerMessageId is the
 *     redelivery idempotency anchor — Meta retries re-hit the webhook's dupe
 *     check, never a double capture);
 *  2. rate the LAST AI reply — the exact pattern of the widget rate route
 *     (Message.rating UP/DOWN upsert, no note). Skipped only when the thread
 *     has no AI reply to rate (staff-only thread): the prompt is still
 *     consumed and thanked, we just have nothing to attach a rating to;
 *  3. consume the prompt (terminal CAPTURED — the same resolution can never
 *     prompt again);
 *  4. localized thank-you (SYSTEM row, prompt's language);
 *  5. reorder the thread + increment the unread counter (atomic) — the
 *     rating IS an inbound the staff has not read. Status stays RESOLVED: a
 *     rating is not a conversation continuation.
 */
export async function captureCsatRating(opts: {
  orgId: string;
  waMessageId: string;
  rating: "UP" | "DOWN";
  prompt: { id: string; conversationId: string; meta: string | null };
}): Promise<void> {
  const lang = promptLang(opts.prompt.meta);
  await db.message.create({
    data: {
      conversationId: opts.prompt.conversationId,
      orgId: opts.orgId,
      senderType: "VISITOR",
      content: opts.rating === "UP" ? "👍" : "👎",
      deliveryStatus: "SENT",
      providerMessageId: opts.waMessageId,
      meta: JSON.stringify({ csatRating: opts.rating } satisfies MessageMeta),
    },
  });
  const lastAi = await db.message.findFirst({
    where: { conversationId: opts.prompt.conversationId, senderType: "AI" },
    orderBy: { createdAt: "desc" },
    select: { id: true },
  });
  if (lastAi) {
    await db.message.update({ where: { id: lastAi.id }, data: { rating: opts.rating } });
  }
  await db.message.update({
    where: { id: opts.prompt.id },
    data: { meta: JSON.stringify({ csat: "CAPTURED", csatLang: lang } satisfies MessageMeta) },
  });
  await db.message.create({
    data: {
      conversationId: opts.prompt.conversationId,
      orgId: opts.orgId,
      senderType: "SYSTEM",
      content: CSAT_THANKS_TEXT[lang === "en" ? 1 : 0],
      meta: JSON.stringify({ csat: "THANKED", csatLang: lang } satisfies MessageMeta),
    },
  });
  await db.conversation.update({
    where: { id: opts.prompt.conversationId },
    data: { lastMessageAt: new Date(), unreadCount: { increment: 1 } },
  });
}

/**
 * Any other reply clears the pending state (terminal ANSWERED) — the prompt
 * was seen and answered in prose, so no rating is captured and the thread
 * continues through normal turn handling. Preserves csatLang for the audit
 * trail (what language the customer was prompted in).
 */
export async function markCsatPromptAnswered(
  promptId: string,
  meta: string | null,
): Promise<void> {
  await db.message.update({
    where: { id: promptId },
    data: { meta: JSON.stringify({ csat: "ANSWERED", csatLang: promptLang(meta) } satisfies MessageMeta) },
  });
}
