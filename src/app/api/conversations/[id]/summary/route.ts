import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { handleApiError, jsonOk, HttpError } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/guard";
import { generateConversationSummary } from "@/lib/server/summary";
import { API_ERROR_CODES } from "@/lib/types";

/**
 * POST /api/conversations/[id]/summary — user-triggered (re)generation of the
 * AI handoff summary. Fails loudly (502) so staff can retry; takeover's
 * auto-summary is the fire-and-forget sibling sharing the same helper.
 */
export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireAuth("SUPPORT_AGENT");
    const { id } = await params;
    const conv = await db.conversation.findUnique({ where: { id }, select: { orgId: true } });
    if (!conv || conv.orgId !== ctx.orgId) throw new HttpError(API_ERROR_CODES.NOT_FOUND, "المحادثة غير موجودة", 404);

    const result = await generateConversationSummary(id);
    return jsonOk(result); // { summary, at }
  } catch (e) {
    return handleApiError(e);
  }
}
