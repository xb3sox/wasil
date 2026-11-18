import { NextRequest } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { handleApiError, jsonOk, HttpError } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/guard";
import { toAppointmentDTO } from "@/lib/server/serialize";
import { API_ERROR_CODES } from "@/lib/types";

// Same enum set the PATCH route validates transitions against — free strings
// went straight into the Prisma where-clause before (.max(40) was the only gate).
const STATUS_QUERY = z.enum(["REQUESTED", "CONFIRMED", "REJECTED", "CANCELLED", "COMPLETED"]).optional();

// Page size + one extra row so `hasMore` can be derived without a count query.
const PAGE_SIZE = 200;

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireAuth("SUPPORT_AGENT");
    // Validate the filter param like conversations GET — unbounded values must
    // never reach the Prisma where-clause.
    const status = STATUS_QUERY.safeParse(req.nextUrl.searchParams.get("status") || undefined);
    if (!status.success) throw new HttpError(API_ERROR_CODES.VALIDATION, "قيمة الحالة غير صالحة", 400);
    // Server-scoped lookup (ISSUE-046.5): the inbox details pane requests only
    // the selected conversation's rows — same hygiene as the conversations GET
    // bounds its params (trim + cap, never a raw query value in the where).
    const conversationId = (req.nextUrl.searchParams.get("conversationId") ?? "").trim().slice(0, 64);
    // Row-count cursor for the "load more" button (same contract as leads GET).
    const offsetRaw = Number(req.nextUrl.searchParams.get("offset") ?? "0");
    const offset = Number.isInteger(offsetRaw) && offsetRaw > 0 && offsetRaw <= 100000 ? offsetRaw : 0;
    const rows = await db.appointmentRequest.findMany({
      where: {
        orgId: ctx.orgId,
        ...(status.data ? { status: status.data } : {}),
        ...(conversationId ? { conversationId } : {}),
        // Belt-and-suspenders playground isolation (ISSUE-110 phase 1) — see
        // /api/leads for the rationale (null-conversation rows stay visible).
        AND: [{ OR: [{ conversationId: null }, { conversation: { channel: { not: "PLAYGROUND" } } }] }],
      },
      include: { contact: { select: { name: true } } },
      orderBy: { createdAt: "desc" },
      take: PAGE_SIZE + 1,
      ...(offset ? { skip: offset } : {}),
    });
    // take+1 probe: hasMore without a second COUNT query; slice BEFORE mapping.
    const hasMore = rows.length > PAGE_SIZE;
    const page = rows.slice(0, PAGE_SIZE);
    return jsonOk({ appointments: page.map(toAppointmentDTO), hasMore });
  } catch (e) {
    return handleApiError(e);
  }
}
