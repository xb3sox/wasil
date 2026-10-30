import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { handleApiError, jsonOk } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/guard";
import { toConversationDTO } from "@/lib/server/serialize";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireAuth("SUPPORT_AGENT");
    const sp = req.nextUrl.searchParams;
    const status = sp.get("status");
    const channel = sp.get("channel");
    const agentId = sp.get("agentId");
    const q = sp.get("q");

    const conversations = await db.conversation.findMany({
      where: {
        orgId: ctx.orgId,
        ...(status ? { status } : {}),
        ...(channel === "WHATSAPP" ? { channel: { in: ["WHATSAPP", "WHATSAPP_SIM"] } } : channel ? { channel } : {}),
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
      take: 100,
    });
    return jsonOk(conversations.map(toConversationDTO));
  } catch (e) {
    return handleApiError(e);
  }
}
