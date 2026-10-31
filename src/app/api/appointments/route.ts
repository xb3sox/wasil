import { NextRequest } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { handleApiError, jsonOk, HttpError } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/guard";
import { toAppointmentDTO } from "@/lib/server/serialize";
import { API_ERROR_CODES } from "@/lib/types";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireAuth("SUPPORT_AGENT");
    // Validate the filter param like conversations GET — free strings go into
    // the Prisma where-clause, so bound them instead of trusting raw input.
    const status = z.string().max(40).optional().safeParse(req.nextUrl.searchParams.get("status") ?? undefined);
    if (!status.success) throw new HttpError(API_ERROR_CODES.VALIDATION, "قيمة الحالة غير صالحة", 400);
    const appts = await db.appointmentRequest.findMany({
      where: { orgId: ctx.orgId, ...(status.data ? { status: status.data } : {}) },
      include: { contact: { select: { name: true } } },
      orderBy: { createdAt: "desc" },
      take: 200,
    });
    return jsonOk(appts.map(toAppointmentDTO));
  } catch (e) {
    return handleApiError(e);
  }
}
