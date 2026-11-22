import { NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { handleApiError, parseBody, jsonOk, HttpError } from "@/lib/server/http";
import { rateLimit, clientIp } from "@/lib/server/ratelimit";
import { newToken, hashToken } from "@/lib/server/auth";
import { publicAgentData, assertAllowedOrigin, widgetCorsHeaders, withCors } from "@/lib/server/agent-utils";
import { findAgentForWidget } from "@/lib/server/demo";
import { getEntitlements } from "@/lib/server/usage";
import { emitAnalyticsEvent, isFirstOccurrence, noteLiveConversationCreated } from "@/lib/server/analytics-events";
import { riyadhDayKey } from "@/lib/tz";
import { stripBidiOverrides } from "@/lib/sanitize";
import { parseJson } from "@/lib/server/json";
import { API_ERROR_CODES } from "@/lib/types";
import type { WidgetConfig } from "@/lib/types";

/**
 * ISSUE-127 C3 — E.164-ish visitor phone, normalized the way every other
 * lead/contact surface normalizes it: separators (space dash dot parens)
 * collapse, then optional-+ + 8–15 digits (the WhatsApp route's digit window
 * and the leads dialog's 8–15 digit-count rule). The output ALWAYS carries a
 * leading "+" so org contact matching is stable across surfaces.
 */
const visitorPhoneSchema = z
  .string()
  .trim()
  .max(24)
  .transform((v) => v.replace(/[\s\-().]/g, ""))
  .refine((v) => /^\+?\d{8,15}$/.test(v), { message: "رقم جوال غير صالح — مثال: +9665xxxxxxxx" })
  .transform((v) => (v.startsWith("+") ? v : `+${v}`));

const schema = z.object({
  visitorId: z.string().min(8).max(64),
  // Echo-verify resume pair: the widget stores both and re-presents them on
  // boot. A valid pair keeps its capability (idempotent handshake, multi-tab
  // safe); anything else gets a FRESH thread — an existing thread's capability
  // is never re-issued without proof (hash-at-rest means it can't be either).
  conversationId: z.string().max(64).optional(),
  sessionToken: z.string().min(32).max(64).optional(),
  // ISSUE-127 C3 — optional pre-chat identity (the widget only sends these
  // from the agent-gated pre-chat form). PII lands SOLELY on the org Contact
  // row — never in message bodies, never in the response.
  visitorName: z
    .string()
    .trim()
    .transform(stripBidiOverrides)
    .refine((v) => v.length >= 1 && v.length <= 80, { message: "الاسم يجب أن يكون بين 1 و 80 حرفًا" })
    .optional(),
  visitorPhone: visitorPhoneSchema.optional(),
});

/** Read-time pre-chat gate — mirrors the config route's defensive degrade. */
function preChatEnabled(widgetConfig: string): boolean {
  const cfg = parseJson<WidgetConfig>(widgetConfig, {});
  return cfg.preChat?.enabled === true && (cfg.preChat.askName === true || cfg.preChat.askPhone === true);
}

// ── F-06 (audit): session-creation flood caps — parity with the message
// route's daily ceilings. The burst limiter in POST stops seconds-scale
// hammering; these two DAILY ceilings (Riyadh-day buckets) stop slow-drip
// conversation farming against the org's monthly quota: 100 sessions/day/IP,
// and per-org max(100, monthlyQuota/30) so a fleet of rotating IPs can't
// open more than one day's fair share of the plan budget.
const DAILY_WINDOW_MS = 24 * 3600 * 1000;
const PER_IP_DAILY_LIMIT = 100;
const PER_ORG_DAILY_FLOOR = 100;

/** CORS preflight for cross-site widget embedding. */
export async function OPTIONS(req: NextRequest, { params }: { params: Promise<{ publicId: string }> }) {
  // Contract consistency: a DB hiccup must not turn the preflight into an
  // opaque 500 — degrade to a bodyless 204 (browsers only need the headers).
  try {
    const { publicId } = await params;
    const agent = await db.agent.findUnique({ where: { publicId }, select: { allowedOrigins: true } });
    return new Response(null, {
      status: 204,
      headers: widgetCorsHeaders(agent?.allowedOrigins ?? "[]", req),
    });
  } catch {
    return new Response(null, { status: 204, headers: widgetCorsHeaders("[]", req) });
  }
}

/** Initializes (or resumes) a visitor session — privacy-conscious, no PII required. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ publicId: string }> }) {
  try {
    const { publicId } = await params;
    const ip = clientIp(req);
    const rl = rateLimit(`wsession:${ip}`, 10, 60_000);
    if (!rl.ok) throw new HttpError(API_ERROR_CODES.RATE_LIMIT, "عدد كبير من المحاولات — انتظر قليلًا", 429);

    const { visitorId, conversationId, sessionToken, visitorName, visitorPhone } = await parseBody(req, schema);
    // Demo self-heal: heals ONLY a missing public-demo row on an unseeded DB
    // (ISSUE-086) — see findAgentForWidget in lib/server/demo.ts.
    const agent = await findAgentForWidget(publicId);
    if (!agent || agent.status !== "ACTIVE") throw new HttpError(API_ERROR_CODES.NOT_FOUND, "embed_invalid", 404);
    assertAllowedOrigin(agent.allowedOrigins, req);
    const cors = widgetCorsHeaders(agent.allowedOrigins, req);

    // Echo-verify resume: the presented capability must hash-match THIS thread
    // (widget channel only — WhatsApp threads carry no capability) and the
    // visitorId must agree. On success the SAME token is echoed back — the
    // server stores only its hash and never needs the raw value again.
    if (conversationId && sessionToken) {
      const conv = await db.conversation.findFirst({
        where: {
          id: conversationId,
          orgId: agent.orgId,
          agentId: agent.id,
          channel: "WIDGET",
          sessionTokenHash: hashToken(sessionToken),
        },
      });
      if (conv && (!conv.visitorId || conv.visitorId === visitorId)) {
        const pub = publicAgentData(agent);
        return withCors(
          await jsonOk({
            conversationId: conv.id,
            sessionToken,
            displayName: pub.displayName,
            greeting: pub.welcomeMessage,
            color: pub.color,
            position: pub.position,
            status: conv.status,
          }),
          cors,
        );
      }
    }

    // No provable resume → fresh thread with a fresh capability.
    //
    // F-06 daily ceilings live HERE (audit r5: they used to tick before the
    // resume branch), so an idempotent resume that creates no conversation
    // burns no creation slot — the caps are scoped to "a session opens a
    // billed thread", and a validated resume opens nothing. The 10/min burst
    // limiter above still applies to every handshake.
    const dayKey = riyadhDayKey(new Date());
    const ipDaily = rateLimit(`wsession:daily:${ip}:${dayKey}`, PER_IP_DAILY_LIMIT, DAILY_WINDOW_MS);
    if (!ipDaily.ok) {
      throw new HttpError(API_ERROR_CODES.RATE_LIMIT, "تم تجاوز الحد اليومي لبدء المحادثات من هذا الجهاز — حاول مجددًا غدًا.", 429);
    }
    // Per-org daily cap — same floor formula as the message route, but a
    // separate `worg:daily` bucket so session creations never consume the
    // org's message budget: max(100, monthlyQuota/30).
    const ents = await getEntitlements(agent.orgId);
    const orgDailyCap = Math.max(PER_ORG_DAILY_FLOOR, Math.ceil(ents.messagesPerMonth / 30));
    const orgDaily = rateLimit(`worg:daily:${agent.orgId}:${dayKey}`, orgDailyCap, DAILY_WINDOW_MS);
    if (!orgDaily.ok) {
      throw new HttpError(API_ERROR_CODES.RATE_LIMIT, "تم تجاوز الحد اليومي لبدء المحادثات في هذه المساحة — حاول مجددًا غدًا.", 429);
    }

    // ISSUE-127 C3 — pre-chat identity (agent-gated), AFTER every route-level
    // wall so rejected floods never write contact rows: when the agent enabled
    // the form, find-or-create the org Contact BEFORE the thread so the fresh
    // conversation row links it. Mirrors the WhatsApp ingest link
    // (webhooks/whatsapp/route.ts:198-215): match by phone first, else create
    // with the name; the (orgId, phone) unique arbitrates concurrent submits
    // (P2002 → re-fetch the winner). A name-only submit reuses the visitor's
    // own contact (Contact.visitorId) so storage-cleared reloads don't farm
    // duplicate rows. When the form is DISABLED, supplied PII is dropped —
    // the agent never opted into storing it (PII-free-by-default posture).
    let contactId: string | null = null;
    if (preChatEnabled(agent.widgetConfig) && (visitorName || visitorPhone)) {
      let contact = visitorPhone
        ? await db.contact.findFirst({ where: { orgId: agent.orgId, phone: visitorPhone } })
        : visitorName
          ? await db.contact.findFirst({ where: { orgId: agent.orgId, visitorId } })
          : null;
      if (!contact) {
        try {
          contact = await db.contact.create({
            data: {
              orgId: agent.orgId,
              name: visitorName ?? null,
              phone: visitorPhone ?? null,
              channel: "WIDGET",
              visitorId,
            },
          });
        } catch (err) {
          // Concurrent submits for the same phone — adopt the winner's row.
          if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002" && visitorPhone) {
            contact = await db.contact.findFirst({ where: { orgId: agent.orgId, phone: visitorPhone } });
          } else {
            throw err;
          }
        }
      } else if (visitorName && !contact.name) {
        // Phone-matched contact created elsewhere (WhatsApp) without a name —
        // the pre-chat submit fills the blank instead of staying anonymous.
        contact = await db.contact.update({ where: { id: contact.id }, data: { name: visitorName } });
      }
      contactId = contact?.id ?? null;
    }

    const token = newToken();
    const conversation = await db.conversation.create({
      data: {
        orgId: agent.orgId,
        agentId: agent.id,
        channel: "WIDGET",
        visitorId,
        sessionTokenHash: hashToken(token),
        status: "AI_HANDLING",
        handlingMode: "AI",
        // ISSUE-127 C3 — pre-chat contact link (null when the form is off).
        contactId,
      },
    });
    // Funnel events (ISSUE-110 phase 7): a fresh embedded session is the
    // widget-install proof point (widget_installed); the shared live-conversation
    // marker then records conversation_started + the org's first
    // first_live_conversation. Demo/sandbox traffic never reaches this route.
    try {
      if (await isFirstOccurrence(agent.orgId, "widget_installed")) {
        await emitAnalyticsEvent({ orgId: agent.orgId, agentId: agent.id, eventType: "widget_installed", entityRef: conversation.id, metadata: { origin: req.headers.get("origin") ?? null } });
      }
    } catch {
      // funnel bookkeeping must never fail the handshake
    }
    await noteLiveConversationCreated({ orgId: agent.orgId, agentId: agent.id, conversationId: conversation.id, channel: "WIDGET" });
    const pub = publicAgentData(agent);
    return withCors(
      await jsonOk({
        conversationId: conversation.id,
        sessionToken: token,
        displayName: pub.displayName,
        greeting: pub.welcomeMessage,
        color: pub.color,
        position: pub.position,
        status: conversation.status,
      }),
      cors,
    );
  } catch (e) {
    const { publicId } = await params;
    const agent = await db.agent.findUnique({ where: { publicId }, select: { allowedOrigins: true } }).catch(() => null);
    return withCors(await handleApiError(e), widgetCorsHeaders(agent?.allowedOrigins ?? "[]", req));
  }
}
