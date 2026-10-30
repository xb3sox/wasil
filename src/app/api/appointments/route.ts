import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { handleApiError, jsonOk } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/guard";
import { toAppointmentDTO } from "@/lib/server/serialize";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireAuth("SUPPORT_AGENT");
    const status = req.nextUrl.searchParams.get("status");
    const appts = await db.appointmentRequest.findMany({
      where: { orgId: ctx.orgId, ...(status ? { status } : {}) },
      include: { contact: { select: { name: true } } },
      orderBy: { createdAt: "desc" },
      take: 200,
    });
    return jsonOk(appts.map(toAppointmentDTO));
  } catch (e) {
    return handleApiError(e);
  }
}
