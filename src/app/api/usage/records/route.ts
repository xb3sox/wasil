import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { handleApiError, jsonOk } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/guard";
import { toUsageRecordDTO } from "@/lib/server/serialize";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireAuth("VIEWER");
    const limit = Math.min(200, Math.max(1, parseInt(req.nextUrl.searchParams.get("limit") ?? "50", 10) || 50));
    const records = await db.usageRecord.findMany({
      where: { orgId: ctx.orgId },
      include: { agent: { select: { name: true } } },
      orderBy: { createdAt: "desc" },
      take: limit,
    });
    return jsonOk(records.map(toUsageRecordDTO));
  } catch (e) {
    return handleApiError(e);
  }
}
