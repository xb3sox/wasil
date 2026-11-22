import { NextRequest } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { handleApiError, jsonOk, HttpError } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/guard";
import { API_ERROR_CODES, PRIORITIES } from "@/lib/types";

// P23 Task 1-c — queue counts for the inbox list header's Mine / Unassigned /
// All segment (Chatwoot conversation-filter). One grouped pass over the SAME
// where-clause shape the list route filters by (minus the assignment filter —
// the queues ARE the assignment cuts), so the segment's counts always agree
// with the list the other filters produce. groupBy keeps it a single query:
// per-assignee buckets fold into mine / unassigned / all.

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireAuth("SUPPORT_AGENT");
    const sp = req.nextUrl.searchParams;
    // Mirror the list route's zod contract (same bounds, same keys) — a client
    // that builds valid list queries builds valid count queries.
    const parsed = z
      .object({
        status: z.string().max(40).optional(),
        channel: z.string().max(40).optional(),
        q: z.string().max(120).optional(),
        priority: z.enum(PRIORITIES).optional(),
        labelId: z.string().max(64).optional(),
      })
      .safeParse({
        status: sp.get("status") ?? undefined,
        channel: sp.get("channel") ?? undefined,
        q: sp.get("q") ?? undefined,
        priority: sp.get("priority") ?? undefined,
        labelId: sp.get("labelId") ?? undefined,
      });
    if (!parsed.success) throw new HttpError(API_ERROR_CODES.VALIDATION, "معايير تصفية غير صالحة", 400);
    const { status, channel, q, priority, labelId } = parsed.data;

    // ISSUE-110 phase 1 parity: PLAYGROUND threads stay out of the live inbox
    // unless explicitly asked for (identical branch to the list route).
    const channelWhere = channel
      ? channel === "WHATSAPP"
        ? { channel: { in: ["WHATSAPP", "WHATSAPP_SIM"] } }
        : { channel }
      : { channel: { not: "PLAYGROUND" } };

    const rows = await db.conversation.groupBy({
      by: ["assignedUserId"],
      where: {
        orgId: ctx.orgId,
        ...(status ? { status } : {}),
        ...channelWhere,
        ...(priority ? { priority } : {}),
        // Join-row filter: only THIS org's conversations can carry this org's
        // label joins, so a foreign labelId matches nothing (honest 0s).
        ...(labelId ? { labels: { some: { labelId } } } : {}),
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
      _count: { _all: true },
    });

    let mine = 0;
    let unassigned = 0;
    let all = 0;
    for (const r of rows) {
      const n = r._count._all;
      all += n;
      if (r.assignedUserId === null) unassigned += n;
      else if (r.assignedUserId === ctx.userId) mine += n;
    }
    return jsonOk({ mine, unassigned, all });
  } catch (e) {
    return handleApiError(e);
  }
}
