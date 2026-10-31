import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { handleApiError, jsonOk, HttpError } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/guard";
import { audit, AUDIT_ACTIONS } from "@/lib/server/audit";
import { API_ERROR_CODES } from "@/lib/types";

export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireAuth("ADMIN");
    const { id } = await params;
    const channel = await db.channelConnection.findUnique({ where: { id } });
    if (!channel || channel.orgId !== ctx.orgId) throw new HttpError(API_ERROR_CODES.NOT_FOUND, "القناة غير موجودة", 404);
    await db.channelConnection.update({ where: { id }, data: { status: "DISCONNECTED", connectedAt: null } });
    await audit({ orgId: ctx.orgId, actorRef: ctx.userName, action: AUDIT_ACTIONS.CHANNEL_DISCONNECT, resourceRef: id, metadata: { channelType: channel.channelType } });
    return jsonOk({ ok: true });
  } catch (e) {
    return handleApiError(e);
  }
}
