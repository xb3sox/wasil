import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { handleApiError, jsonOk, HttpError } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/guard";
import { API_ERROR_CODES } from "@/lib/types";

/**
 * ISSUE-127 C3 (2026-11-22) — POST /api/conversations/[id]/read.
 *
 * Zeroes the org-level unread counter (chatcn 99+ badge pattern): the inbox
 * fires this when a conversation becomes the SELECTED one. Bodyless POST —
 * same shape as takeover/resolve. Deliberately writes NO audit row: it is
 * reversible view state at selection frequency (every open), not a
 * handling/triage transition (same ruling as the pin toggle, ISSUE-127 C2).
 */
export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireAuth("SUPPORT_AGENT");
    const { id } = await params;
    // Cross-org id is a 404 — no existence leak, same contract as the sibling
    // conversation routes.
    const conv = await db.conversation.findUnique({
      where: { id },
      select: { orgId: true, unreadCount: true },
    });
    if (!conv || conv.orgId !== ctx.orgId) throw new HttpError(API_ERROR_CODES.NOT_FOUND, "المحادثة غير موجودة", 404);

    // DTO check: a thread already at zero stays untouched — selection churn
    // (click-away/click-back, idle polls) never produces a write.
    if (conv.unreadCount > 0) {
      await db.conversation.update({ where: { id }, data: { unreadCount: 0 } });
    }
    return jsonOk({ ok: true, unreadCount: 0 });
  } catch (e) {
    return handleApiError(e);
  }
}
