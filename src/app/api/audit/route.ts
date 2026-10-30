import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { handleApiError, jsonOk } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/guard";
import { toAuditDTO } from "@/lib/server/serialize";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireAuth("ADMIN");
    const limit = Math.min(300, Math.max(1, parseInt(req.nextUrl.searchParams.get("limit") ?? "100", 10) || 100));
    const events = await db.auditEvent.findMany({
      where: { orgId: ctx.orgId },
      orderBy: { occurredAt: "desc" },
      take: limit,
    });
    return jsonOk(events.map(toAuditDTO));
  } catch (e) {
    return handleApiError(e);
  }
}
