import { db } from "@/lib/db";
import { handleApiError, jsonOk } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/guard";
import { toChannelDTO } from "@/lib/server/serialize";

export async function GET() {
  try {
    const ctx = await requireAuth("ADMIN");
    const channels = await db.channelConnection.findMany({
      where: { orgId: ctx.orgId },
      orderBy: { createdAt: "desc" },
    });
    return jsonOk(channels.map(toChannelDTO));
  } catch (e) {
    return handleApiError(e);
  }
}
