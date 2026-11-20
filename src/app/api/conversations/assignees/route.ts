import { handleApiError, jsonOk } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/guard";
import { db } from "@/lib/db";

// ISSUE-122 — acting-assignee candidates for the inbox "assign to" control.
//
// Least-privilege split from /api/team (ADMIN-gated, full PII): the inbox
// needs ONLY id + display name to render a dropdown, and SUPPORT_AGENTs need
// it — so this endpoint projects exactly those two fields. VIEWERs are
// excluded (they cannot act on conversations); names are not a new exposure
// (assignedUserName already renders on every conversation row).
export async function GET() {
  try {
    const ctx = await requireAuth("SUPPORT_AGENT");
    const rows = await db.membership.findMany({
      where: {
        orgId: ctx.orgId,
        role: { in: ["OWNER", "ADMIN", "AGENT_MANAGER", "SUPPORT_AGENT"] },
      },
      select: { user: { select: { id: true, name: true } } },
      orderBy: { createdAt: "asc" },
    });
    return jsonOk({ assignees: rows.map((r) => r.user) });
  } catch (e) {
    return handleApiError(e);
  }
}
