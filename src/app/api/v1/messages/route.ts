import { NextRequest } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { handleApiError, parseBody, jsonOk, HttpError } from "@/lib/server/http";
import { rateLimit, clientIp } from "@/lib/server/ratelimit";
import { requireApiKey } from "@/lib/server/integrations";
import { getEntitlements } from "@/lib/server/usage";
import { runChatTurn } from "@/lib/server/chat-engine";
import { emitAnalyticsEvent } from "@/lib/server/analytics-events";
import { API_ERROR_CODES } from "@/lib/types";
import type { Citation } from "@/lib/types";
import { stripBidiOverrides } from "@/lib/sanitize";

const schema = z.object({
  publicId: z.string().min(1).max(64),
  /* ISSUE-127 C1: bidi/URL sanitation (lib/sanitize) — Trojan-Source
   * overrides stripped BEFORE the length cap; the 4000-char rejection
   * itself is unchanged (nothing is truncated that zod would reject). */
  message: z.string().transform(stripBidiOverrides).pipe(z.string().min(1).max(4000)),
  visitorId: z.string().min(8).max(64).optional(),
  // Accepted for API symmetry — the engine auto-detects the reply language
  // from each message (detectLanguage) and needs no forced override.
  language: z.enum(["ar", "en"]).optional(),
});

/** SSE error codes emitted by the engine → plain HTTP statuses for the REST API. */
const STATUS_BY_CODE: Record<string, number> = {
  NOT_FOUND: 404,
  AGENT_PAUSED: 409,
  AGENT_ARCHIVED: 409,
  HUMAN_HANDLING: 409,
  QUOTA_EXCEEDED: 429,
  AI_PROVIDER: 502,
  AI_EMPTY: 502,
  NETWORK: 502,
};

/**
 * Public REST chat API (Chatbase-style) — `Authorization: Bearer wasil_…`.
 * Runs the SAME engine as the website widget (persistence, usage metering,
 * quota enforcement, deterministic actions) but non-streaming: the SSE event
 * sequence is collected into a single JSON answer.
 */
export async function POST(req: NextRequest) {
  try {
    // Scope gate: the key must explicitly carry `messages:send` (keys created
    // with an empty/legacy scope list are grandfathered — see requireApiKey).
    const { orgId } = await requireApiKey(req, "messages:send");
    // IP-keyed: the key id would correlate shared integrations behind one NAT.
    const rl = rateLimit(`apiv1:${clientIp(req)}`, 30, 60_000);
    if (!rl.ok) throw new HttpError(API_ERROR_CODES.RATE_LIMIT, "عدد كبير من الطلبات — انتظر قليلًا ثم أعد المحاولة", 429);

    const { publicId, message, visitorId } = await parseBody(req, schema);

    const agent = await db.agent.findFirst({ where: { publicId, orgId } });
    if (!agent) throw new HttpError(API_ERROR_CODES.NOT_FOUND, "الوكيل غير موجود", 404);
    if (agent.status !== "ACTIVE") {
      throw new HttpError("AGENT_PAUSED", "الوكيل غير مفعّل حاليًا — فعّله لإرسال الرسائل.", 409);
    }

    // Same entitlement gate the widget enforces — the public API must never be
    // a quota bypass (the engine re-checks internally as defense-in-depth).
    // Inline instead of assertMessageQuota (which resolves void by contract —
    // quota.test.ts pins that) so the loaded entitlements can be handed to the
    // engine below (PERF-2: one getEntitlements pass per turn, not two).
    const ents = await getEntitlements(orgId);
    if (ents.usedMessages >= ents.messagesPerMonth) {
      // Funnel truth (final-audit fix): route-level quota wall — the engine
      // never runs on this path, so the upgrade-moment event fires here.
      await emitAnalyticsEvent({ orgId, agentId: agent.id, eventType: "limit_reached" });
      throw new HttpError(
        API_ERROR_CODES.QUOTA,
        "استهلاكت حد رسائل خطتك لهذا الشهر — قم بالترقية للاستمرار.",
        429,
        { used: ents.usedMessages, limit: ents.messagesPerMonth },
      );
    }

    let answer = "";
    let citations: Citation[] = [];
    let conversationId: string | undefined;
    let messageId: string | null = null;
    let failure: { code: string; message: string } | null = null;

    const gen = runChatTurn({
      orgId,
      agentId: agent.id,
      conversationId: null, // API turns are stateless one-shots — a fresh thread per call
      visitorId: visitorId ?? null,
      sessionToken: null,
      // API-3 (audit): "API" is a NEW channel marker on the free-form channel
      // string — one-shot turns used to pose as "WIDGET", so retention/ops
      // could not target them. The retention sweep ages these rows by
      // lastMessageAt already; the channel just makes them filterable.
      channel: "API",
      message,
      stream: false,
      precomputedEntitlements: ents,
    });
    for await (const ev of gen) {
      if (ev.type === "error") {
        failure = { code: ev.code ?? "INTERNAL", message: ev.message ?? "تعذر توليد الرد" };
        break; // for-await close → engine finally: lock released, reservation settled
      }
      if (ev.type === "meta") {
        if (!conversationId && ev.conversationId) conversationId = ev.conversationId;
        if (ev.sources) citations = ev.sources;
      } else if (ev.type === "delta") {
        answer += ev.text ?? "";
      } else if (ev.type === "done") {
        if (ev.conversationId) conversationId = ev.conversationId;
        if (ev.messageId) messageId = ev.messageId;
      }
    }

    if (failure) {
      throw new HttpError(failure.code, failure.message, STATUS_BY_CODE[failure.code] ?? 502);
    }
    if (!answer.trim()) throw new HttpError("AI_EMPTY", "لم يصل رد من النموذج", 502);

    return jsonOk({ conversationId, messageId, answer, citations });
  } catch (e) {
    return handleApiError(e);
  }
}
