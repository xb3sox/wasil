import { NextRequest } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { handleApiError, parseBody, jsonOk, HttpError } from "@/lib/server/http";
import { rateLimit, clientIp } from "@/lib/server/ratelimit";
import { hashToken } from "@/lib/server/auth";
import { runChatTurn, sseStream } from "@/lib/server/chat-engine";
import { getEntitlements } from "@/lib/server/usage";
import { riyadhDayKey } from "@/lib/tz";
import { assertAllowedOrigin, widgetCorsHeaders, withCors } from "@/lib/server/agent-utils";
import { emitAnalyticsEvent } from "@/lib/server/analytics-events";
import { API_ERROR_CODES } from "@/lib/types";
import { stripBidiOverrides } from "@/lib/sanitize";

const schema = z.object({
  visitorId: z.string().min(8).max(64),
  // Server-issued capability token — binds the caller to THIS thread (see
  // messages route). Replaces conversationId+visitorId as the auth pair.
  sessionToken: z.string().min(32).max(64),
  conversationId: z.string().max(64).nullish(),
  /* ISSUE-127 C1: bidi/URL sanitation (lib/sanitize) — Trojan-Source
   * overrides are stripped BEFORE the length cap so they neither count
   * toward it nor survive into persistence. The cap itself is unchanged
   * (zod still rejects >2000 after stripping — nothing is silently
   * truncated that zod would have rejected). */
  message: z.string().transform(stripBidiOverrides).pipe(z.string().min(1).max(2000)),
});

// ── Widget flood caps (the REAL defense — see assertAllowedOrigin's note) ──
// The burst limiter below stops seconds-scale hammering; these two DAILY
// ceilings (Riyadh-day buckets) stop slow-drip extraction of the org's monthly
// quota: 100 msgs/day/IP, and per-org max(100, monthlyQuota/30) so a fleet of
// rotating IPs can't drain more than one day's fair share of the plan budget.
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

/** Public widget chat — rate-limited, quota-enforced, tenant-isolated, SSE streaming. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ publicId: string }> }) {
  try {
    const { publicId } = await params;
    // Agent + CORS first: every response from this point (including the 429)
    // must carry the allowlist CORS headers or cross-site customers can't read it.
    const agent = await db.agent.findUnique({ where: { publicId } });
    if (!agent || agent.status !== "ACTIVE") throw new HttpError(API_ERROR_CODES.NOT_FOUND, "embed_invalid", 404);
    assertAllowedOrigin(agent.allowedOrigins, req);
    const cors = widgetCorsHeaders(agent.allowedOrigins, req);

    // Rate limit BEFORE body parsing — the one fully-public chat endpoint must
    // never buffer unauthenticated bodies for requests it is about to reject.
    const rl = rateLimit(`wmsg:${clientIp(req)}`, 30, 5 * 60_000); // IP-only key: visitorId is client-controlled
    if (!rl.ok) {
      return withCors(
        await jsonOk(
          { code: API_ERROR_CODES.RATE_LIMIT, message: "عدد كبير من الرسائل — انتظر قليلًا ثم أعد المحاولة." },
          { status: 429 },
        ),
        cors,
      );
    }

    const { visitorId, sessionToken, conversationId, message } = await parseBody(req, schema);

    // Per-IP daily ceiling — visitorId is client-controlled, the IP is the only
    // stable caller identity (keyed per Riyadh day).
    const dayKey = riyadhDayKey(new Date());
    const ipDaily = rateLimit(`wmsg:${clientIp(req)}:${dayKey}`, PER_IP_DAILY_LIMIT, DAILY_WINDOW_MS);
    if (!ipDaily.ok) {
      return withCors(
        await jsonOk(
          { code: API_ERROR_CODES.RATE_LIMIT, message: "تم تجاوز الحد اليومي للرسائل من هذا الجهاز — حاول مجددًا غدًا." },
          { status: 429 },
        ),
        cors,
      );
    }

    // Monthly plan quota + per-org daily cap — entitlements are loaded once and
    // reused for both checks (assertMessageQuota would re-query them).
    const ents = await getEntitlements(agent.orgId);
    if (ents.usedMessages >= ents.messagesPerMonth) {
      // Funnel truth (final-audit fix): the upgrade-moment event must fire on
      // the route-level wall too, not only in the engine (which never runs on
      // this path). Best-effort — emitAnalyticsEvent never throws.
      await emitAnalyticsEvent({ orgId: agent.orgId, agentId: agent.id, eventType: "limit_reached" });
      return withCors(
        await jsonOk(
          { code: API_ERROR_CODES.QUOTA, message: "استهلاكت حد رسائل خطتك لهذا الشهر — قم بالترقية للاستمرار." },
          { status: 429 },
        ),
        cors,
      );
    }
    const orgDailyCap = Math.max(PER_ORG_DAILY_FLOOR, Math.ceil(ents.messagesPerMonth / 30));
    const orgDaily = rateLimit(`worg:${agent.orgId}:${dayKey}`, orgDailyCap, DAILY_WINDOW_MS);
    if (!orgDaily.ok) {
      return withCors(
        await jsonOk(
          { code: API_ERROR_CODES.RATE_LIMIT, message: "تم تجاوز الحد اليومي لرسائل هذه المساحة — حاول مجددًا غدًا." },
          { status: 429 },
        ),
        cors,
      );
    }

    // Visitor binding: a supplied conversationId may only be used with the
    // server-issued sessionToken for it — never a same-org conversation of
    // another agent, and never a WhatsApp thread (sessionTokenHash is null
    // there, which would make the token check vacuous). The visitorId equality
    // check stays as defense-in-depth.
    let activeConversationId: string | null = null;
    if (conversationId) {
      const conv = await db.conversation.findFirst({
        where: { id: conversationId, orgId: agent.orgId, agentId: agent.id, channel: "WIDGET", sessionTokenHash: hashToken(sessionToken) },
      });
      if (conv && (!conv.visitorId || conv.visitorId === visitorId)) activeConversationId = conv.id;
    }

    /* ISSUE-127 C3 (2026-11-22) — unread badge (chatcn 99+ pattern): every
     * visitor inbound on a BOUND thread increments the org-level unread
     * counter atomically (Prisma increment, never read-then-write);
     * POST /api/conversations/[id]/read zeroes it on staff open. Staff
     * replies/notes never pass through this public route, and the increment
     * sits after every route-level wall (rate limits, quota) so rejected
     * floods never count. Fallback-create turns (no conversationId) mint
     * their thread inside the engine, outside this route's reach — the
     * session handshake always creates the thread first, so real widget
     * visitors are bound before their first message. */
    if (activeConversationId) {
      await db.conversation.update({
        where: { id: activeConversationId },
        data: { unreadCount: { increment: 1 } },
      });
    }

    const gen = runChatTurn({
      orgId: agent.orgId,
      agentId: agent.id,
      conversationId: activeConversationId,
      visitorId,
      sessionToken: activeConversationId ? null : sessionToken, // fallback-create path stamps the capability
      channel: "WIDGET",
      message,
      stream: true,
      // PERF-2 (audit): entitlements were already loaded for the pre-checks
      // above — hand them to the engine instead of re-running the same
      // aggregates inside the turn.
      precomputedEntitlements: ents,
    });
    return withCors(
      new Response(sseStream(gen), {
        headers: {
          "content-type": "text/event-stream; charset=utf-8",
          "cache-control": "no-cache, no-transform",
          connection: "keep-alive",
        },
      }),
      cors,
    );
  } catch (e) {
    const { publicId } = await params;
    const agent = await db.agent.findUnique({ where: { publicId }, select: { allowedOrigins: true } }).catch(() => null);
    return withCors(await handleApiError(e), widgetCorsHeaders(agent?.allowedOrigins ?? "[]", req));
  }
}
