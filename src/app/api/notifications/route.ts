import { NextRequest } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { handleApiError, parseBody, jsonOk } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/guard";
import { toNotificationDTO } from "@/lib/server/serialize";

/** Latest 50 notifications for the active org, newest first. */
export async function GET() {
  try {
    const ctx = await requireAuth("VIEWER");
    const [rows, unread] = await Promise.all([
      db.notification.findMany({
        where: { orgId: ctx.orgId },
        orderBy: { createdAt: "desc" },
        take: 50,
      }),
      db.notification.count({ where: { orgId: ctx.orgId, readAt: null } }),
    ]);
    return jsonOk({ notifications: rows.map(toNotificationDTO), unreadCount: unread });
  } catch (e) {
    return handleApiError(e);
  }
}

const patchSchema = z.object({
  ids: z.array(z.string().min(1).max(64)).max(50).optional(),
  all: z.boolean().optional(),
});

/** Marks notifications read (specific ids, or every unread one with `all`). */
export async function PATCH(req: NextRequest) {
  try {
    const ctx = await requireAuth("VIEWER");
    const { ids, all } = await parseBody(req, patchSchema);
    if (all) {
      await db.notification.updateMany({
        where: { orgId: ctx.orgId, readAt: null },
        data: { readAt: new Date() },
      });
    } else if (ids?.length) {
      await db.notification.updateMany({
        where: { orgId: ctx.orgId, id: { in: ids }, readAt: null },
        data: { readAt: new Date() },
      });
    }
    return jsonOk({ ok: true });
  } catch (e) {
    return handleApiError(e);
  }
}
