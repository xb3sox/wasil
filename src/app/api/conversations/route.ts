import { NextRequest } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { handleApiError, jsonOk, HttpError } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/guard";
import { toConversationDTO } from "@/lib/server/serialize";
import { API_ERROR_CODES } from "@/lib/types";

// Page size + one extra row so `hasMore` can be derived without a count query.
const PAGE_SIZE = 100;

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireAuth("SUPPORT_AGENT");
    const sp = req.nextUrl.searchParams;
    // Validate the client-supplied filters (zod-everywhere contract) before
    // they reach the Prisma where-clause.
    const parsed = z
      .object({
        status: z.string().max(40).optional(),
        channel: z.string().max(40).optional(),
        agentId: z.string().max(64).optional(),
        q: z.string().max(120).optional(),
        // Row-count cursor for the inbox "load more" button (see listPage()).
        offset: z.coerce.number().int().min(0).max(100000).optional(),
      })
      .safeParse({
        status: sp.get("status") ?? undefined,
        channel: sp.get("channel") ?? undefined,
        agentId: sp.get("agentId") ?? undefined,
        q: sp.get("q") ?? undefined,
        offset: sp.get("offset") ?? undefined,
      });
    if (!parsed.success) throw new HttpError(API_ERROR_CODES.VALIDATION, "معايير تصفية غير صالحة", 400);
    const { status, channel, agentId, q, offset } = parsed.data;

    // ISSUE-110 phase 1: PLAYGROUND threads are internal tests — the live
    // inbox excludes them unless the caller EXPLICITLY asks for the channel.
    // (The playground panel keeps its own in-memory transcript; onboarding
    // counts playground rows directly, not through this list.)
    const channelWhere = channel
      ? channel === "WHATSAPP"
        ? { channel: { in: ["WHATSAPP", "WHATSAPP_SIM"] } }
        : { channel }
      : { channel: { not: "PLAYGROUND" } };

    const rows = await db.conversation.findMany({
      where: {
        orgId: ctx.orgId,
        ...(status ? { status } : {}),
        ...channelWhere,
        ...(agentId ? { agentId } : {}),
        ...(q
          ? {
              OR: [
                { title: { contains: q } },
                { contact: { name: { contains: q } } },
                { messages: { some: { content: { contains: q } } } },
              ],
            }
          : {}),
      },
      include: {
        agent: { select: { name: true } },
        contact: { select: { id: true, name: true, phone: true, email: true } },
        assignedTo: { select: { id: true, name: true } },
        messages: { orderBy: { createdAt: "desc" }, take: 1, select: { content: true } },
        _count: { select: { messages: true } },
      },
      orderBy: { lastMessageAt: "desc" },
      take: PAGE_SIZE + 1,
      ...(offset ? { skip: offset } : {}),
    });
    // take+1 probe: hasMore without a second COUNT query; slice BEFORE mapping.
    const hasMore = rows.length > PAGE_SIZE;
    const page = rows.slice(0, PAGE_SIZE);
    return jsonOk({ conversations: page.map(toConversationDTO), hasMore });
  } catch (e) {
    return handleApiError(e);
  }
}
