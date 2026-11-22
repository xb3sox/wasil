import "server-only";
import { db } from "@/lib/db";
import { sendEmail, type MailTemplate } from "./email";
import { noteLiveConversationCreated } from "./analytics-events";
import { EMAIL_WEBHOOK_SECRET, RESEND_API_KEY } from "./config";
import { stripBidiOverrides, sanitizeSenderName, truncateMessage } from "@/lib/sanitize";
import type { MessageMeta } from "@/lib/types";

/**
 * EMAIL support channel (C4-a) — the universal second channel.
 *
 * Product pattern: mirror the WhatsApp channel exactly (sandbox-honest,
 * webhook-inbound, env-gated provider), with EMAIL's own threading law where
 * the two channels genuinely differ:
 *
 *  INBOUND  — POST /api/webhooks/email accepts a PROVIDER-AGNOSTIC normalized
 *  JSON payload (any forwarding service / inbound-parse provider can adapt to
 *  it), HMAC-verified against EMAIL_WEBHOOK_SECRET (raw body, timing-safe).
 *  Threading is by RFC-5322 headers, NOT by open-thread continuity: an
 *  In-Reply-To/References id that matches a stored inbound email's
 *  providerMessageId appends to THAT conversation; anything else is a NEW
 *  conversation (title = subject, contact find-or-create by email) — a fresh
 *  email from the same customer is a new thread, exactly like every mail
 *  client treats it. After the visitor row is persisted, the AI turn is a
 *  DURABLE chat.turn JOB (the WhatsApp webhook's D38 handoff — the engine's
 *  find-or-create by providerMessageId resumes/redelivers identically).
 *
 *  OUTBOUND — sendReplyEmail() builds a "Re: <subject>" MailTemplate with
 *  In-Reply-To/References threading headers and rides the existing sendEmail
 *  (Resend; sandbox-mocked when RESEND_API_KEY is unset — replies are logged
 *  as [email:mock], never silently "sent"). deliverStaffReplyEmail() is the
 *  one-call helper the conversations messages POST wires in (see its doc).
 *
 *  CSAT (documented decision): EMAIL is EXCLUDED from the in-thread 👍/👎
 *  prompt set for now (resolve route gates on WHATSAPP*). A bare emoji makes
 *  no sense as a mail reply and a "reply 1-5" prompt is a bigger UX surface —
 *  follow-up: a reply-based rating parser for EMAIL threads.
 */

/** Route path the channels card displays (origin-joined client-side). */
export const EMAIL_WEBHOOK_PATH = "/api/webhooks/email";

/** Inbound body cap — email texts run longer than chat bodies (WhatsApp caps
 *  at Meta's own 4096; mail has no provider cap, so we bound abuse ourselves). */
const EMAIL_TEXT_CAP = 16_384;

/** Conversation title (subject) cap — generous vs. the inbox's truncated
 *  one-line display, small vs. any SQLite row-size concern. */
const EMAIL_SUBJECT_CAP = 200;

/** Max parsed References ids considered for threading — RFC chains grow
 *  unboundedly; the root id (always first) is the one that matters. */
const THREAD_ID_CAP = 50;

/* ─────────────────────── inbound normalization ─────────────────────── */

export interface InboundEmail {
  /** Canonical (bracket-stripped, trimmed) provider Message-ID — the
   *  providerMessageId idempotency anchor + threading key. */
  messageId: string;
  fromEmail: string;
  fromName: string | null;
  toEmail: string;
  subject: string | null;
  text: string;
  inReplyTo: string | null;
  references: string | null;
}

/** RFC-5322 ids arrive both as `<abc@def>` and bare `abc@def` depending on
 *  the forwarding provider — canonicalize to the bare form so the stored
 *  providerMessageId and every later header comparison agree. */
export function normalizeMessageId(id: string): string {
  return id.trim().replace(/^<+/, "").replace(/>+$/, "").trim();
}

/** Threading candidates from an inbound's In-Reply-To + References headers:
 *  every whitespace-separated token, canonicalized, newest-first
 *  (In-Reply-To precedes the References chain in practice). */
export function emailThreadCandidates(inReplyTo: string | null, references: string | null): string[] {
  const tokens = `${inReplyTo ?? ""} ${references ?? ""}`.split(/\s+/);
  const out: string[] = [];
  for (const t of tokens) {
    const id = normalizeMessageId(t);
    if (id && !out.includes(id) && out.length < THREAD_ID_CAP) out.push(id);
  }
  return out;
}

function validEmail(s: string): boolean {
  // Deliberately permissive (provider payloads, not user forms): one @,
  // non-empty local/domain, sane length — normalization lowercases; the
  // product's own zod email law stays untouched for client inputs.
  return s.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
}

/**
 * Validate + sanitize the provider-agnostic inbound payload. Provider traffic
 * is HMAC-trusted, not user JSON — but the SAME hygiene law as the WhatsApp
 * webhook applies (ISSUE-127 C1): bidi overrides stripped from text/subject,
 * sender names sanitized, everything length-bounded before persistence.
 * Returns null when the payload is not a routable inbound email.
 */
export function normalizeInboundEmail(raw: unknown): InboundEmail | null {
  if (!raw || typeof raw !== "object") return null;
  const p = raw as Record<string, unknown>;
  const messageId = typeof p.messageId === "string" ? normalizeMessageId(p.messageId) : "";
  const fromEmail = typeof p.fromEmail === "string" ? p.fromEmail.trim().toLowerCase() : "";
  const toEmail = typeof p.toEmail === "string" ? p.toEmail.trim().toLowerCase() : "";
  const text = typeof p.text === "string" ? p.text : "";
  if (!messageId || messageId.length > 998) return null;
  if (!validEmail(fromEmail) || !validEmail(toEmail)) return null;
  if (!text.trim()) return null;
  // html? is accepted for provider compatibility but intentionally unused —
  // the visitor message stores the canonical plain text (AI + inbox consume
  // text; rendering arbitrary inbound HTML is an XSS surface with no payoff).
  const fromName =
    typeof p.fromName === "string" && p.fromName.trim() ? sanitizeSenderName(p.fromName) : null;
  const subjectRaw = typeof p.subject === "string" ? p.subject : "";
  const subject = subjectRaw.trim()
    ? truncateMessage(stripBidiOverrides(subjectRaw), EMAIL_SUBJECT_CAP).text
    : null;
  return {
    messageId,
    fromEmail,
    fromName,
    toEmail,
    subject,
    text: truncateMessage(stripBidiOverrides(text), EMAIL_TEXT_CAP).text,
    inReplyTo: typeof p.inReplyTo === "string" && p.inReplyTo.trim() ? normalizeMessageId(p.inReplyTo) : null,
    references: typeof p.references === "string" && p.references.trim()
      ? truncateMessage(p.references, 4000).text
      : null,
  };
}

/* ─────────────────────── tenant resolution ─────────────────────── */

/**
 * Resolve which org an inbound email belongs to, by the mailbox the customer
 * wrote to (toEmail). Two honest layers, mirroring the WhatsApp webhook's
 * never-misroute law:
 *  1. An EMAIL ChannelConnection whose config carries that mailbox
 *     (CONNECTED|PENDING) — the multi-workspace path.
 *  2. Exactly-one-org deployments (the SMB reality this product targets, and
 *     every sandbox): route to THE org — cross-tenant misrouting is impossible
 *     by construction when only one tenant exists.
 * Multi-workspace + no registered mailbox → null → the webhook acks and skips
 * (never "newest org", the historical WhatsApp misroute bug class).
 */
export async function resolveEmailTargetOrg(toEmail: string): Promise<string | null> {
  const conns = await db.channelConnection.findMany({
    where: { channelType: "EMAIL", status: { in: ["CONNECTED", "PENDING"] } },
    select: { orgId: true, config: true },
  });
  for (const c of conns) {
    try {
      const cfg = JSON.parse(c.config) as { email?: unknown };
      if (typeof cfg.email === "string" && cfg.email.trim().toLowerCase() === toEmail) {
        return c.orgId;
      }
    } catch {
      /* malformed config row — next candidate */
    }
  }
  const orgCount = await db.organization.count();
  if (orgCount === 1) {
    const org = await db.organization.findFirst({ select: { id: true } });
    return org?.id ?? null;
  }
  return null;
}

/* ─────────────────────── contact continuity ─────────────────────── */

// Contact.email carries NO DB unique (the [orgId, phone] unique arbitrates
// WhatsApp only) — the find-or-create gets its own keyed lock, the same
// single-process posture as whatsapp-thread.ts (D18).
const contactLocks = new Map<string, Promise<void>>();

/** Find-or-create the sender's contact by email so every mail from the same
 *  address belongs to the same person (WhatsApp contact continuity, keyed on
 *  the channel's own identifier — phone there, email here). */
export async function findEmailContact(opts: {
  orgId: string;
  email: string;
  name: string | null;
}): Promise<{ id: string } | null> {
  const lockKey = `email-contact:${opts.orgId}:${opts.email}`;
  const prev = contactLocks.get(lockKey) ?? Promise.resolve();
  let release!: () => void;
  const gate = new Promise<void>((res) => {
    release = res;
  });
  contactLocks.set(lockKey, gate);
  try {
    await prev.catch(() => {});
    const existing = await db.contact.findFirst({
      where: { orgId: opts.orgId, email: opts.email },
      select: { id: true },
    });
    if (existing) return existing;
    const created = await db.contact.create({
      data: {
        orgId: opts.orgId,
        email: opts.email,
        name: opts.name,
        channel: "EMAIL",
      },
      select: { id: true },
    });
    return created;
  } finally {
    release();
    if (contactLocks.get(lockKey) === gate) contactLocks.delete(lockKey);
  }
}

/* ─────────────────────── threading + conversation ─────────────────────── */

/**
 * EMAIL thread resolution (the channel's equivalent of
 * resolveWhatsAppConversation, with mail's own law):
 *  1. In-Reply-To/References id matching a stored EMAIL inbound's
 *     providerMessageId → THAT conversation (the reply joins the thread its
 *     header points at — resolved threads reopen through the engine exactly
 *     like WhatsApp reopen-on-inbound when the AI still owns them).
 *  2. Otherwise a NEW conversation: channel EMAIL, title = subject,
 *     AI_HANDLING. No open-thread continuity — a fresh email is a fresh
 *     thread, the mail-client mental model.
 */
export async function resolveEmailConversation(opts: {
  orgId: string;
  agentId: string;
  contactId: string;
  subject: string | null;
  inReplyTo: string | null;
  references: string | null;
}): Promise<string> {
  const candidates = emailThreadCandidates(opts.inReplyTo, opts.references);
  if (candidates.length) {
    const threaded = await db.message.findFirst({
      where: {
        orgId: opts.orgId,
        providerMessageId: { in: candidates },
        conversation: { channel: "EMAIL" },
      },
      orderBy: { createdAt: "desc" },
      select: { conversationId: true },
    });
    if (threaded) return threaded.conversationId;
  }
  const created = await db.conversation.create({
    data: {
      orgId: opts.orgId,
      agentId: opts.agentId,
      contactId: opts.contactId,
      channel: "EMAIL",
      title: opts.subject,
      status: "AI_HANDLING",
      handlingMode: "AI",
    },
    select: { id: true },
  });
  // Funnel truth: an EMAIL row is a live customer conversation, same as
  // WIDGET/WHATSAPP/API (first_live_conversation journey step included).
  await noteLiveConversationCreated({
    orgId: opts.orgId,
    agentId: opts.agentId,
    conversationId: created.id,
    channel: "EMAIL",
  });
  return created.id;
}

/**
 * Pre-persist the inbound visitor row (the email meta MUST live on it —
 * subject + threading ids for the outbound reply path — and the engine's
 * create path writes none of that). Find-or-create by providerMessageId: the
 * engine's own find-or-create then ADOPTS this row instead of duplicating it,
 * so redeliveries and job re-executions stay single-row. Returns null when a
 * concurrent delivery already persisted it (P2002 race — the winner owns the
 * enqueue).
 */
export async function persistInboundEmailMessage(opts: {
  orgId: string;
  conversationId: string;
  email: InboundEmail;
}): Promise<boolean> {
  const existing = await db.message.findFirst({
    where: { providerMessageId: opts.email.messageId },
    select: { id: true },
  });
  if (existing) return false;
  const meta: MessageMeta = {
    email: {
      messageId: opts.email.messageId,
      subject: opts.email.subject ?? undefined,
      inReplyTo: opts.email.inReplyTo,
      references: opts.email.references,
    },
  };
  try {
    await db.message.create({
      data: {
        conversationId: opts.conversationId,
        orgId: opts.orgId,
        senderType: "VISITOR",
        content: opts.email.text,
        deliveryStatus: "SENT",
        providerMessageId: opts.email.messageId,
        meta: JSON.stringify(meta),
      },
    });
    return true;
  } catch (err) {
    if ((err as { code?: string })?.code === "P2002") return false;
    throw err;
  }
}

/* ─────────────────────── outbound replies ─────────────────────── */

/** Escape for the HTML wrapper (email.ts SEC-3 law — reply text is
 *  staff/A-generated free text interpolated into mail HTML). */
function escapeHtml(s: string): string {
  return s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/** Collapse stacked "Re:"/"رد:" prefixes and re-prefix exactly once (the
 *  RFC-5322 canonical form — reply chains must not grow a prefix per hop). */
export function replySubject(subject: string): string {
  const base = subject.trim().replace(/^(?:(?:re|رد)\s*:\s*)+/i, "").trim();
  return base ? `Re: ${base}` : "Re:";
}

/**
 * The reply template: bilingual-safe by construction — the body is the
 * reply text verbatim (whatever language the staff/AI wrote), the wrapper
 * carries no prose of its own beyond the shared AR/EN brand footer, and the
 * HTML mirrors email.ts's shell aesthetic (same card, fonts, footer).
 */
export function buildReplyEmailTemplate(opts: { subject: string; text: string }): MailTemplate {
  const subject = replySubject(opts.subject);
  const html = `<!doctype html><html dir="auto"><body style="margin:0;padding:24px;background:#f7f7f8;font-family:system-ui,-apple-system,'Segoe UI',Tahoma,sans-serif;">
<div style="max-width:520px;margin:0 auto;background:#ffffff;border-radius:12px;padding:32px;border:1px solid #ececf0;">
<div style="font-size:14px;line-height:1.7;color:#333;white-space:pre-wrap;">${escapeHtml(opts.text)}</div>
<p style="margin-top:28px;font-size:12px;color:#888;">Wasil AI — واصل AI</p>
</div></body></html>`;
  return { subject, html, text: opts.text };
}

export interface ReplyEmailParams {
  to: string;
  subject: string;
  text: string;
  /** Original inbound's canonical Message-ID → In-Reply-To header. */
  inReplyTo?: string | null;
  /** Full parent chain (parent's References + its own id) → References header. */
  references?: string | null;
}

/**
 * Send a reply-via-email: builds the "Re:" template and rides sendEmail with
 * RFC-5322 threading headers so the customer's mail client groups it with
 * their original thread. Env-gated provider, sandbox-mocked when RESEND_API_KEY
 * is absent ({ ok: true, mock: true } — logged, never faked as delivered).
 */
export async function sendReplyEmail(params: ReplyEmailParams): Promise<{ ok: boolean; mock: boolean; error?: string }> {
  const tpl = buildReplyEmailTemplate({ subject: params.subject, text: params.text });
  const headers: Record<string, string> = {};
  if (params.inReplyTo) headers["In-Reply-To"] = `<${params.inReplyTo}>`;
  if (params.references) {
    // Canonical angle-bracket form: every id wrapped, whitespace-joined.
    headers["References"] = params.references
      .split(/\s+/)
      .map((id) => id.trim())
      .filter(Boolean)
      .map((id) => (id.startsWith("<") ? id : `<${id}>`))
      .join(" ");
  }
  return sendEmail(params.to, tpl, Object.keys(headers).length ? headers : undefined);
}

/** Exact JSON substring an email-meta visitor row carries — the outbound
 *  resolver's cheap filter (the CSAT pending-meta pattern). */
const EMAIL_META_MARKER = '"email":';

/**
 * One-call staff-reply delivery — THE wiring point for the conversations
 * messages POST route (owned elsewhere): after the AGENT row + takeover flip
 * commit, a channel-EMAIL conversation fires
 *   void deliverStaffReplyEmail({ orgId, conversationId, text });
 * This resolves the customer address (conversation contact), the original
 * subject + threading ids (last inbound email meta), and sends. Never throws
 * — a failed/absent outbound leaves the persisted AGENT row as the record
 * (the same fire-and-forget contract as sendEmailSafe).
 */
export async function deliverStaffReplyEmail(opts: {
  orgId: string;
  conversationId: string;
  text: string;
}): Promise<{ ok: boolean; mock: boolean; error?: string }> {
  try {
    const conv = await db.conversation.findFirst({
      where: { id: opts.conversationId, orgId: opts.orgId },
      select: { title: true, contactId: true },
    });
    if (!conv?.contactId) return { ok: false, mock: false, error: "no_contact" };
    const contact = await db.contact.findFirst({
      where: { id: conv.contactId, orgId: opts.orgId },
      select: { email: true },
    });
    if (!contact?.email) return { ok: false, mock: false, error: "no_email" };
    // Newest inbound email row: its meta carries the subject + parent chain.
    const lastInbound = await db.message.findFirst({
      where: {
        conversationId: opts.conversationId,
        senderType: "VISITOR",
        meta: { contains: EMAIL_META_MARKER },
      },
      orderBy: { createdAt: "desc" },
      select: { meta: true },
    });
    let emailMeta: NonNullable<MessageMeta["email"]> | null = null;
    if (lastInbound?.meta) {
      try {
        emailMeta = (JSON.parse(lastInbound.meta) as MessageMeta).email ?? null;
      } catch {
        emailMeta = null;
      }
    }
    const subject = emailMeta?.subject ?? conv.title ?? "";
    const references = emailMeta
      ? [emailMeta.references ?? "", emailMeta.messageId].filter(Boolean).join(" ")
      : null;
    return await sendReplyEmail({
      to: contact.email,
      subject,
      text: opts.text,
      inReplyTo: emailMeta?.messageId ?? null,
      references,
    });
  } catch {
    // Fire-and-forget law — never break the host request.
    return { ok: false, mock: false, error: "send_failed" };
  }
}

/* ─────────────────────── honest status (channels card) ─────────────────────── */

/**
 * Env-derived wiring state for the channels card — booleans ONLY (the public
 * config endpoint serves this; the secret value never leaves the server).
 * "Connected" is honest: inbound needs EMAIL_WEBHOOK_SECRET, outbound needs
 * RESEND_API_KEY; either missing keeps the card in its setup/sandbox state.
 */
export function emailChannelStatus(): { webhookConfigured: boolean; providerConfigured: boolean } {
  return {
    webhookConfigured: EMAIL_WEBHOOK_SECRET.length > 0,
    providerConfigured: RESEND_API_KEY.length > 0,
  };
}
