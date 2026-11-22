import { beforeEach, describe, expect, it, vi } from "vitest";
import { createHmac } from "node:crypto";
import { POST as emailPOST } from "@/app/api/webhooks/email/route";
import {
  buildReplyEmailTemplate,
  deliverStaffReplyEmail,
  normalizeInboundEmail,
  replySubject,
  sendReplyEmail,
} from "@/lib/server/email-channel";
import { EMAIL_WEBHOOK_SECRET } from "@/lib/server/config";
import { db } from "@/lib/db";
import { buildRequest, callRoute, jsonOf, seedAgent, seedOrg, uniq } from "./helpers";
import { runWorkerTick } from "@/lib/server/jobs/worker";

/**
 * C4-a integration suite — EMAIL support channel.
 *
 * Pins webhooks/email/route.ts + lib/server/email-channel.ts:
 *  - HMAC gate: missing/tampered X-Webhook-Signature → 401 (fail-closed
 *    compare); the unconfigured 503/404 path is env-level (same posture the
 *    WhatsApp suite documents — covered by route code review, not pinnable
 *    without a second process);
 *  - tenant routing by the REGISTERED mailbox (ChannelConnection EMAIL
 *    config) — unknown mailbox + multiple orgs is acked and skipped, never
 *    routed to "some" org (the WhatsApp misroute law);
 *  - new conversation + contact find-or-create by fromEmail (title =
 *    subject, channel EMAIL, email threading meta on the visitor row);
 *  - threading: an inbound whose In-Reply-To matches a stored inbound's
 *    canonical providerMessageId appends to THAT conversation;
 *  - idempotent redelivery (providerMessageId unique);
 *  - bidi strip on the persisted visitor text;
 *  - per-org rate limit (240/min);
 *  - unread increment + DURABLE chat.turn enqueue (drained by runWorkerTick,
 *    chat engine mocked at the module boundary — ISSUE-031 law: AI calls
 *    never exercised);
 *  - outbound: template build ("Re:", escaping), threading headers, and the
 *    deliverStaffReplyEmail resolver (sendEmail mocked at the module boundary
 *    — the sandbox mock behavior itself is email.ts's contract).
 */

const chat = vi.hoisted(() => ({
  runChatTurn: vi.fn(),
  resolveWhatsAppConversation: vi.fn(),
}));
vi.mock("@/lib/server/chat-engine", () => chat);

// Outbound capture: sendEmail mocked at the module boundary so the reply
// tests can assert (to, template, headers) without network/Resend.
const mail = vi.hoisted(() => ({ sendEmail: vi.fn() }));
vi.mock("@/lib/server/email", () => ({
  sendEmail: mail.sendEmail,
  sendEmailSafe: vi.fn(),
}));

const signedHeaders = (raw: string) => ({
  "content-type": "application/json",
  "x-webhook-signature": createHmac("sha256", EMAIL_WEBHOOK_SECRET).update(raw).digest("hex"),
});

function emailPayload(opts: {
  messageId: string;
  fromEmail?: string;
  fromName?: string;
  toEmail: string;
  subject?: string;
  text?: string;
  inReplyTo?: string;
  references?: string;
}) {
  return JSON.stringify({
    messageId: opts.messageId,
    fromEmail: opts.fromEmail ?? "sara@example.com",
    fromName: opts.fromName ?? "سارة",
    toEmail: opts.toEmail,
    subject: opts.subject ?? "استفسار عن الطلب",
    text: opts.text ?? "السلام عليكم، وصل طلبي متأخرًا",
    ...(opts.inReplyTo !== undefined ? { inReplyTo: opts.inReplyTo } : {}),
    ...(opts.references !== undefined ? { references: opts.references } : {}),
  });
}

/** Registers the org's support mailbox — the multi-workspace routing key. */
async function registerMailbox(orgId: string, mailbox: string): Promise<void> {
  await db.channelConnection.create({
    data: { orgId, channelType: "EMAIL", status: "CONNECTED", config: JSON.stringify({ email: mailbox }) },
  });
}

async function postSigned(raw: string): Promise<Response> {
  return callRoute(
    emailPOST,
    buildRequest("/api/webhooks/email", { method: "POST", headers: signedHeaders(raw), body: raw }),
    { scopeHeaders: {} },
  );
}

/** Drains the job queue to empty — one tick executes at most JOBS_PER_TICK
 * (25) jobs, so volume cases (the rate-limit test enqueues 240) need the
 * loop. Capped so a pathological retry loop cannot hang a case. */
async function drainAllJobs(): Promise<void> {
  for (let i = 0; i < 40; i++) {
    const pending = await db.job.count({ where: { status: "PENDING" } });
    if (!pending) return;
    await runWorkerTick();
  }
}

beforeEach(async () => {
  // Hermetic queue: drain leftovers from earlier cases FIRST (cases that
  // assert mid-pipeline state don't tick), then reset the mocks — each
  // case's spy/row assertions see only its own traffic.
  await drainAllJobs();
  chat.runChatTurn.mockReset();
  chat.runChatTurn.mockImplementation(() => (async function* () {})());
  chat.resolveWhatsAppConversation.mockReset();
  mail.sendEmail.mockReset();
  mail.sendEmail.mockResolvedValue({ ok: true, mock: true });
});

/* ─────────────────────── HMAC gate ─────────────────────── */

describe("email webhook — X-Webhook-Signature gate", () => {
  it("rejects a MISSING signature header with 401", async () => {
    const raw = emailPayload({ messageId: uniq("mid"), toEmail: "support@shop.sa" });
    const res = await callRoute(
      emailPOST,
      buildRequest("/api/webhooks/email", { method: "POST", headers: { "content-type": "application/json" }, body: raw }),
      { scopeHeaders: {} },
    );
    expect(res.status).toBe(401);
  });

  it("rejects a TAMPERED signature with 401 — fail closed", async () => {
    const raw = emailPayload({ messageId: uniq("mid"), toEmail: "support@shop.sa" });
    const res = await callRoute(
      emailPOST,
      buildRequest("/api/webhooks/email", {
        method: "POST",
        headers: { "content-type": "application/json", "x-webhook-signature": "0".repeat(64) },
        body: raw,
      }),
      { scopeHeaders: {} },
    );
    expect(res.status).toBe(401);
  });

  it("accepts a VALID signature and fast-acks with 200 {received:true}", async () => {
    const raw = emailPayload({ messageId: uniq("mid"), toEmail: "support@nowhere.sa" });
    const res = await postSigned(raw);
    expect(res.status).toBe(200);
    await expect(jsonOf(res)).resolves.toEqual({ received: true });
  });
});

/* ─────────────────────── routing + threading ─────────────────────── */

describe("email webhook — inbound pipeline", () => {
  it("creates a NEW conversation (title=subject) + contact by email, persists the visitor row with threading meta, increments unread, and enqueues a durable EMAIL turn", async () => {
    const org = await seedOrg();
    await seedAgent(org.id);
    const mailbox = uniq("support") + "@shop.sa";
    await registerMailbox(org.id, mailbox);

    const mid = uniq("mid");
    const res = await postSigned(emailPayload({ messageId: mid, toEmail: mailbox, text: "مرحبا، أبغى أستفسر" }));
    expect(res.status).toBe(200);

    // Contact continuity by email (the WhatsApp path's phone equivalent).
    const contact = await db.contact.findFirst({ where: { orgId: org.id, email: "sara@example.com" } });
    expect(contact).not.toBeNull();
    expect(contact?.name).toBe("سارة");
    expect(contact?.channel).toBe("EMAIL");

    const conv = await db.conversation.findFirst({ where: { orgId: org.id, channel: "EMAIL" } });
    expect(conv).not.toBeNull();
    expect(conv?.title).toBe("استفسار عن الطلب");
    expect(conv?.status).toBe("AI_HANDLING");
    expect(conv?.contactId).toBe(contact?.id);
    expect(conv?.unreadCount).toBe(1);

    const visitor = await db.message.findFirst({ where: { providerMessageId: mid } });
    expect(visitor).not.toBeNull();
    expect(visitor?.senderType).toBe("VISITOR");
    expect(visitor?.content).toBe("مرحبا، أبغى أستفسر");
    expect(visitor?.conversationId).toBe(conv?.id);
    const meta = JSON.parse(visitor?.meta ?? "{}") as { email?: { messageId: string; subject: string } };
    expect(meta.email?.messageId).toBe(mid);
    expect(meta.email?.subject).toBe("استفسار عن الطلب");

    // Durable AI turn (D38) — drained by the worker tick, chat engine mocked.
    await runWorkerTick();
    expect(chat.runChatTurn).toHaveBeenCalledTimes(1);
    const turn = chat.runChatTurn.mock.calls[0][0] as {
      orgId: string; channel: string; conversationId: string; waMessageId: string; contactId: string;
    };
    expect(turn.orgId).toBe(org.id);
    expect(turn.channel).toBe("EMAIL");
    expect(turn.conversationId).toBe(conv?.id);
    expect(turn.waMessageId).toBe(mid);
    expect(turn.contactId).toBe(contact?.id);
  });

  it("threads an In-Reply-To reply onto the SAME conversation (no new thread, contact reused)", async () => {
    const org = await seedOrg();
    await seedAgent(org.id);
    const mailbox = uniq("support") + "@shop.sa";
    await registerMailbox(org.id, mailbox);

    const mid1 = uniq("mid");
    await postSigned(emailPayload({ messageId: mid1, toEmail: mailbox }));
    const conv1 = await db.conversation.findFirst({ where: { orgId: org.id, channel: "EMAIL" } });
    expect(conv1).not.toBeNull();

    // The customer replies to our answer: In-Reply-To points at the ORIGINAL
    // inbound id (angle-bracketed, as mail clients send it).
    const mid2 = uniq("mid");
    const res = await postSigned(
      emailPayload({
        messageId: mid2,
        toEmail: mailbox,
        text: "شكرًا، وصلني الرد",
        inReplyTo: `<${mid1}>`,
        references: `<${mid1}>`,
      }),
    );
    expect(res.status).toBe(200);

    // Still exactly ONE EMAIL conversation — the reply joined the thread.
    expect(await db.conversation.count({ where: { orgId: org.id, channel: "EMAIL" } })).toBe(1);
    const visitor2 = await db.message.findFirst({ where: { providerMessageId: mid2 } });
    expect(visitor2?.conversationId).toBe(conv1?.id);
    expect(visitor2?.content).toBe("شكرًا، وصلني الرد");

    // Unread stacks: 1 (first) + 1 (reply).
    const conv = await db.conversation.findFirst({ where: { orgId: org.id, channel: "EMAIL" } });
    expect(conv?.unreadCount).toBe(2);
  });

  it("idempotent redelivery — the same messageId is a no-op (one row, one turn)", async () => {
    const org = await seedOrg();
    await seedAgent(org.id);
    const mailbox = uniq("support") + "@shop.sa";
    await registerMailbox(org.id, mailbox);

    const raw = emailPayload({ messageId: uniq("mid"), toEmail: mailbox });
    const res1 = await postSigned(raw);
    const res2 = await postSigned(raw); // provider redelivery
    expect(res1.status).toBe(200);
    expect(res2.status).toBe(200);

    await runWorkerTick();
    expect(chat.runChatTurn).toHaveBeenCalledTimes(1);
    expect(await db.conversation.count({ where: { orgId: org.id, channel: "EMAIL" } })).toBe(1);
    expect(await db.contact.count({ where: { orgId: org.id, email: "sara@example.com" } })).toBe(1);
    const conv = await db.conversation.findFirst({ where: { orgId: org.id, channel: "EMAIL" } });
    expect(conv?.unreadCount).toBe(1);
  });

  it("strips bidi override controls from the persisted visitor text (ISSUE-127 C1 law)", async () => {
    const org = await seedOrg();
    await seedAgent(org.id);
    const mailbox = uniq("support") + "@shop.sa";
    await registerMailbox(org.id, mailbox);

    const mid = uniq("mid");
    // RLE (U+202B) + RLO (U+202E) wrapped around the text — Trojan-Source.
    const poisoned = "\u202Eمرحبا\u202B";
    await postSigned(emailPayload({ messageId: mid, toEmail: mailbox, text: poisoned }));

    const visitor = await db.message.findFirst({ where: { providerMessageId: mid } });
    expect(visitor?.content).toBe("مرحبا");
  });

  it("routes by the REGISTERED mailbox only — an unknown mailbox with multiple orgs is acked and skipped, never misrouted", async () => {
    const orgA = await seedOrg();
    const orgB = await seedOrg();
    await seedAgent(orgA.id);
    await seedAgent(orgB.id);
    await registerMailbox(orgA.id, uniq("support") + "@a.sa");
    await registerMailbox(orgB.id, uniq("support") + "@b.sa");

    // Earlier cases in this file persist EMAIL rows and the file shares one
    // SQLite DB — assert NO NEW rows from THIS delivery, not a global zero.
    const beforeConvs = await db.conversation.count({ where: { channel: "EMAIL" } });
    const beforeContacts = await db.contact.count({ where: { email: "sara@example.com" } });

    const res = await postSigned(emailPayload({ messageId: uniq("mid"), toEmail: "unknown@nowhere.sa" }));
    expect(res.status).toBe(200);
    await runWorkerTick();

    expect(chat.runChatTurn).not.toHaveBeenCalled();
    expect(await db.contact.count({ where: { email: "sara@example.com" } })).toBe(beforeContacts);
    expect(await db.conversation.count({ where: { channel: "EMAIL" } })).toBe(beforeConvs);
  });

  it("per-org rate limit — the 241st inbound inside the window is acked but not routed", async () => {
    const org = await seedOrg();
    await seedAgent(org.id);
    const mailbox = uniq("support") + "@shop.sa";
    await registerMailbox(org.id, mailbox);

    // Same sender, distinct message ids — every accepted delivery runs the
    // full pipeline; the limiter is keyed per org (email-hook:<orgId>).
    for (let i = 0; i < 241; i++) {
      const res = await postSigned(emailPayload({ messageId: `${uniq("mid")}-${i}`, toEmail: mailbox }));
      expect(res.status).toBe(200);
    }

    // 240 routed (240 conversations — a fresh email is a fresh thread), the
    // 241st never reached persistence. Draining needs multiple ticks (a tick
    // executes at most 25 jobs — the worker's own JOBS_PER_TICK).
    expect(await db.conversation.count({ where: { orgId: org.id, channel: "EMAIL" } })).toBe(240);
    await drainAllJobs();
    const st = await db.job.groupBy({ by: ["status"], _count: true });
    const errSample = await db.job.findMany({ where: { status: { in: ["DEAD", "PENDING", "RUNNING"] } }, select: { status: true, lastError: true, attempts: true }, take: 5 });
    console.log("JOBSTATES", JSON.stringify(st), "SAMPLE", JSON.stringify(errSample), "CALLS", chat.runChatTurn.mock.calls.length);
    expect(chat.runChatTurn).toHaveBeenCalledTimes(240);
  }, 60_000);
});

/* ─────────────────────── normalization unit pins ─────────────────────── */

describe("normalizeInboundEmail", () => {
  it("canonicalizes angle-bracketed ids and lowercases addresses", () => {
    const n = normalizeInboundEmail({
      messageId: "<ABC@host>",
      fromEmail: "Sara@Example.COM",
      toEmail: "Support@Shop.SA",
      subject: "س",
      text: "نص",
    });
    expect(n?.messageId).toBe("ABC@host");
    expect(n?.fromEmail).toBe("sara@example.com");
    expect(n?.toEmail).toBe("support@shop.sa");
  });

  it("rejects unroutable payloads (bad email, empty text, missing id) with null", () => {
    expect(normalizeInboundEmail({ messageId: "a@b", fromEmail: "not-an-email", toEmail: "x@y.sa", subject: "s", text: "t" })).toBeNull();
    expect(normalizeInboundEmail({ messageId: "a@b", fromEmail: "a@b.com", toEmail: "x@y.sa", subject: "s", text: "  " })).toBeNull();
    expect(normalizeInboundEmail({ messageId: "", fromEmail: "a@b.com", toEmail: "x@y.sa", subject: "s", text: "t" })).toBeNull();
    expect(normalizeInboundEmail(null)).toBeNull();
  });
});

/* ─────────────────────── outbound replies ─────────────────────── */

describe("outbound — reply template + headers", () => {
  it("builds a single 'Re:' subject (existing prefixes collapsed) and an escaped, bilingual-safe wrapper", () => {
    expect(replySubject("استفسار عن الطلب")).toBe("Re: استفسار عن الطلب");
    expect(replySubject("Re: Re: استفسار")).toBe("Re: استفسار");
    const tpl = buildReplyEmailTemplate({ subject: "استفسار", text: "وعليكم السلام <b>شكرًا</b> &تفاصيل" });
    expect(tpl.subject).toBe("Re: استفسار");
    expect(tpl.text).toBe("وعليكم السلام <b>شكرًا</b> &تفاصيل"); // text part verbatim
    expect(tpl.html).toContain("&lt;b&gt;شكرًا&lt;/b&gt;"); // HTML part escaped (SEC-3 law)
    expect(tpl.html).toContain("&amp;تفاصيل");
    expect(tpl.html).toContain("Wasil AI — واصل AI"); // shared brand footer
  });

  it("sendReplyEmail passes RFC-5322 threading headers (In-Reply-To/References, angle-bracketed)", async () => {
    const res = await sendReplyEmail({
      to: "sara@example.com",
      subject: "استفسار عن الطلب",
      text: "تفضل التفاصيل",
      inReplyTo: "orig-123@shop.sa",
      references: "root-1@shop.sa orig-123@shop.sa",
    });
    expect(res).toEqual({ ok: true, mock: true });
    expect(mail.sendEmail).toHaveBeenCalledTimes(1);
    const [to, tpl, headers] = mail.sendEmail.mock.calls[0] as [
      string,
      { subject: string },
      Record<string, string> | undefined,
    ];
    expect(to).toBe("sara@example.com");
    expect(tpl.subject).toBe("Re: استفسار عن الطلب");
    expect(headers?.["In-Reply-To"]).toBe("<orig-123@shop.sa>");
    expect(headers?.["References"]).toBe("<root-1@shop.sa> <orig-123@shop.sa>");
  });

  it("sendReplyEmail omits headers entirely when no thread ids are known (fresh subject)", async () => {
    await sendReplyEmail({ to: "a@b.com", subject: "موضوع", text: "نص" });
    expect(mail.sendEmail).toHaveBeenCalledTimes(1);
    expect(mail.sendEmail.mock.calls[0][2]).toBeUndefined();
  });

  it("deliverStaffReplyEmail resolves contact email + last inbound meta (subject, In-Reply-To, full References chain) — the messages-POST one-liner", async () => {
    const org = await seedOrg();
    const agent = await seedAgent(org.id);
    const contact = await db.contact.create({
      data: { orgId: org.id, email: "sara@example.com", name: "سارة", channel: "EMAIL" },
    });
    const conv = await db.conversation.create({
      data: {
        orgId: org.id, agentId: agent.id, contactId: contact.id, channel: "EMAIL",
        title: "استفسار عن الطلب", status: "AI_HANDLING", handlingMode: "AI",
      },
    });
    await db.message.create({
      data: {
        conversationId: conv.id, orgId: org.id, senderType: "VISITOR",
        content: "السلام عليكم", deliveryStatus: "SENT", providerMessageId: "orig-777@shop.sa",
        meta: JSON.stringify({ email: { messageId: "orig-777@shop.sa", subject: "استفسار عن الطلب", inReplyTo: null, references: "root-9@shop.sa" } }),
      },
    });

    const res = await deliverStaffReplyEmail({ orgId: org.id, conversationId: conv.id, text: "تفضل الرد" });
    expect(res).toEqual({ ok: true, mock: true });
    expect(mail.sendEmail).toHaveBeenCalledTimes(1);
    const [to, tpl, headers] = mail.sendEmail.mock.calls[0] as [
      string,
      { subject: string; text: string },
      Record<string, string> | undefined,
    ];
    expect(to).toBe("sara@example.com");
    expect(tpl.subject).toBe("Re: استفسار عن الطلب");
    expect(tpl.text).toBe("تفضل الرد");
    expect(headers?.["In-Reply-To"]).toBe("<orig-777@shop.sa>");
    // Parent chain = inbound's references + its own id.
    expect(headers?.["References"]).toBe("<root-9@shop.sa> <orig-777@shop.sa>");
  });

  it("deliverStaffReplyEmail never throws — a contact without email resolves to { ok:false }", async () => {
    const org = await seedOrg();
    const agent = await seedAgent(org.id);
    const contact = await db.contact.create({ data: { orgId: org.id, channel: "EMAIL" } });
    const conv = await db.conversation.create({
      data: { orgId: org.id, agentId: agent.id, contactId: contact.id, channel: "EMAIL", status: "AI_HANDLING", handlingMode: "AI" },
    });
    const res = await deliverStaffReplyEmail({ orgId: org.id, conversationId: conv.id, text: "رد" });
    expect(res.ok).toBe(false);
    expect(mail.sendEmail).not.toHaveBeenCalled();
  });
});
