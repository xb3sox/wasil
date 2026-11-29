import { NextRequest } from "next/server";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { handleApiError, parseBody, jsonOk, HttpError } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/guard";
import { isWhatsAppLiveConfigured } from "@/lib/server/config";
import { runChatTurn, resolveWhatsAppConversation } from "@/lib/server/chat-engine";
import { assertMessageQuota } from "@/lib/server/usage";
import { rateLimit } from "@/lib/server/ratelimit";
import { API_ERROR_CODES } from "@/lib/types";
import { stripBidiOverrides } from "@/lib/sanitize";

const schema = z.object({
  from: z.string().regex(/^\+?\d{8,20}$/, "رقم غير صالح"),
  /* ISSUE-127 C1: bidi/URL sanitation (lib/sanitize) — Trojan-Source
   * overrides stripped BEFORE the length cap; the 2000-char rejection
   * itself is unchanged (nothing is truncated that zod would reject). */
  text: z.string().transform(stripBidiOverrides).pipe(z.string().min(1).max(2000)),
  // Audit r2 (FN-9): optional agent selection — multi-agent orgs can simulate
  // against a chosen ACTIVE agent instead of always the first-created one.
  agentId: z.string().max(64).optional(),
});

/**
 * WhatsApp simulator — injects an inbound message through the exact same
 * pipeline a real Cloud API webhook uses. Clearly labeled simulation in UI.
 */
export async function POST(req: NextRequest) {
  try {
    const ctx = await requireAuth("ADMIN");
    // ISSUE-030: the simulator is a NON-PRODUCTION surface. When live
    // credentials are configured ("live" defined in exactly one place — the
    // config slot the webhook verifies against), simulate must be unreachable:
    // a spoofed inbound would otherwise inject unverified traffic into the
    // live pipeline. Loud 403, never a silent fallback.
    if (isWhatsAppLiveConfigured()) {
      throw new HttpError(
        API_ERROR_CODES.FORBIDDEN,
        "المحاكاة معطّلة عند تهيئة بيانات اعتماد حقيقية — استخدم رقم اختبار معتمدًا من Meta",
        403,
      );
    }
    // Full AI turn per call — a runaway client could burn the monthly quota in
    // seconds, so rate-limit per user like the other AI entry points.
    const rl = rateLimit(`sim:${ctx.userId}`, 10, 60_000);
    if (!rl.ok) throw new HttpError(API_ERROR_CODES.RATE_LIMIT, "عدد كبير من المحاولات — انتظر دقيقة ثم أعد", 429);
    const { from, text, agentId } = await parseBody(req, schema);
    await assertMessageQuota(ctx.orgId);

    const channel = await db.channelConnection.findFirst({ where: { orgId: ctx.orgId, channelType: "WHATSAPP" } });
    if (!channel) throw new HttpError(API_ERROR_CODES.NOT_FOUND, "اربط قناة واتساب أولًا", 404);
    // Mirror the webhook path (CONNECTED|PENDING only) — simulating turns on a
    // disconnected channel misleads staff testing the integration.
    if (channel.status !== "CONNECTED" && channel.status !== "PENDING") {
      throw new HttpError(API_ERROR_CODES.CONFLICT, "قناة واتساب غير متصلة — أعد الاتصال أولًا", 409);
    }

    // Audit r2 (FN-9): explicit agentId wins; fallback stays first-created
    // ACTIVE agent for single-agent orgs.
    const agent = agentId
      ? await db.agent.findFirst({ where: { orgId: ctx.orgId, id: agentId, status: "ACTIVE" } })
      : await db.agent.findFirst({ where: { orgId: ctx.orgId, status: "ACTIVE" }, orderBy: { createdAt: "asc" } });
    if (!agent) {
      throw new HttpError(
        API_ERROR_CODES.NOT_FOUND,
        agentId ? "الوكيل المحدد غير موجود أو غير نشط" : "لا يوجد وكيل نشط لاستقبال الرسالة",
        404,
      );
    }

    // Contact + conversation continuity — mirror the real webhook path: without
    // a resolved conversationId every simulated message spawned a NEW
    // conversation instead of continuing the contact's open thread.
    const phone = from.startsWith("+") ? from : `+${from}`;
    let contact = await db.contact.findFirst({ where: { orgId: ctx.orgId, phone } });
    if (!contact) {
      // R3 (DB-4): mirror the real webhook's P2002 fallback — a double-submit
      // raced the [orgId, phone] unique and surfaced as a generic 500.
      try {
        contact = await db.contact.create({ data: { orgId: ctx.orgId, phone, channel: "WHATSAPP_SIM" } });
      } catch (err) {
        if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
          contact = await db.contact.findFirst({ where: { orgId: ctx.orgId, phone } });
        } else {
          throw err;
        }
      }
      if (!contact) {
        throw new HttpError(API_ERROR_CODES.CONFLICT, "تعذر إنشاء جهة الاتصال — أعد المحاولة", 409);
      }
    }
    const threadId = await resolveWhatsAppConversation({
      orgId: ctx.orgId,
      agentId: agent.id,
      contactId: contact.id,
      channel: "WHATSAPP_SIM",
    });

    const gen = runChatTurn({
      orgId: ctx.orgId,
      agentId: agent.id,
      conversationId: threadId,
      channel: "WHATSAPP_SIM",
      message: text,
      contactId: contact.id,
      visitorId: null,
      stream: false,
    });

    let conversationId = "";
    let leadCreated = false;
    let appointmentCreated = false;
    let escalated = false;
    for await (const ev of gen) {
      if (ev.type === "meta" && ev.conversationId) conversationId = ev.conversationId;
      if (ev.type === "action") {
        if (ev.action === "lead_created") leadCreated = true;
        if (ev.action === "appointment_created") appointmentCreated = true;
        if (ev.action === "escalated") escalated = true;
      }
      if (ev.type === "error") {
        // Engine errors are client-fixable states (paused agent, human
        // handling, exhausted quota) — surface them as 409/429, not 500.
        const status = ev.code === "QUOTA_EXCEEDED" ? 429 : ev.code === "INTERNAL" ? 500 : 409;
        throw new HttpError(ev.code ?? "INTERNAL", ev.message ?? "تعذرت معالجة الرسالة", status);
      }
    }
    return jsonOk({ conversationId, leadCreated, appointmentCreated, escalated });
  } catch (e) {
    return handleApiError(e);
  }
}
