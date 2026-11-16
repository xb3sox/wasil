import { z } from "zod";
import type { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { handleApiError, parseBody, jsonOk, HttpError } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/guard";
import { invalidateOtherSessions, currentSessionTokenHash } from "@/lib/server/auth";
import { rateLimit, clientIp } from "@/lib/server/ratelimit";
import { audit, AUDIT_ACTIONS } from "@/lib/server/audit";
import { API_ERROR_CODES } from "@/lib/types";

const schema = z.object({ membershipId: z.string().min(1).max(64) });

/**
 * F-16 (audit): ownership transfer. OWNER was immutable by design (role enum
 * excludes OWNER; member removal blocked) — but there was NO way to hand the
 * crown over, leaving an org permanently stuck with its first owner.
 *
 * Rules:
 * - Caller must be the current OWNER (requireAuth("OWNER")).
 * - Target must be another member of the SAME org (fetch-then-verify, 404 on
 *   miss/mismatch — no existence leak), not already the OWNER row, not self.
 * - Atomic swap in one transaction: target → OWNER, caller → ADMIN, so a
 *   crash can never leave an org with zero or two owners. R3 (DB-2): the
 *   swap re-proves ownership INSIDE the tx (conditional demotion), so two
 *   concurrent transfers cannot both flip the same OWNER row.
 * - Audited (team.ownership_transfer) with both parties recorded.
 */
export async function POST(req: NextRequest) {
  try {
    const ctx = await requireAuth("OWNER");
    const rl = rateLimit(`transfer:${clientIp(req)}`, 5, 10 * 60_000);
    if (!rl.ok) {
      throw new HttpError(API_ERROR_CODES.RATE_LIMIT, "عدد كبير من المحاولات — انتظر قليلًا ثم أعد المحاولة", 429);
    }
    const { membershipId } = await parseBody(req, schema);

    const target = await db.membership.findUnique({ where: { id: membershipId } });
    if (!target || target.orgId !== ctx.orgId) {
      throw new HttpError(API_ERROR_CODES.NOT_FOUND, "العضو غير موجود", 404);
    }
    if (target.userId === ctx.userId) {
      throw new HttpError(API_ERROR_CODES.VALIDATION, "لا يمكن نقل الملكية لنفسك", 400);
    }
    if (target.role === "OWNER") {
      throw new HttpError(API_ERROR_CODES.VALIDATION, "هذا العضو مالك بالفعل", 400);
    }

    const me = await db.membership.findUnique({
      where: { userId_orgId: { userId: ctx.userId, orgId: ctx.orgId } },
    });
    if (!me || me.role !== "OWNER") {
      // Race guard: ownership changed between auth and now.
      throw new HttpError(API_ERROR_CODES.FORBIDDEN, "فقط مالك المساحة يمكنه نقل الملكية", 403);
    }

    await db.$transaction(async (tx) => {
      // R3 (DB-2): two concurrent POSTs from the same owner both passed the
      // pre-tx OWNER check, then both committed — an org with two OWNERs.
      // SQLite serializes writes, so the loser's conditional demotion here
      // matches 0 rows and aborts BEFORE the target row is touched.
      const demoted = await tx.membership.updateMany({
        where: { id: me.id, role: "OWNER" },
        data: { role: "ADMIN" },
      });
      if (demoted.count !== 1) {
        throw new HttpError(API_ERROR_CODES.CONFLICT, "تم نقل الملكية للتو — حدّث الصفحة وحاول مجددًا", 409);
      }
      await tx.membership.update({ where: { id: target.id }, data: { role: "OWNER" } });
    });

    // ISSUE-013 (GAP 2): ownership moved AWAY from the caller — their OTHER
    // sessions (other devices that still hold OWNER-era authority) are
    // revoked. The acting session is kept (currentSessionTokenHash) with the
    // recorded rationale: the transfer was just performed in this very
    // session, the OWNER→ADMIN downgrade is re-resolved live from the
    // membership row on every guarded request (guard.ts requireAuth), and
    // killing the actor's browser mid-confirmation adds no security while
    // breaking the flow. The NEW owner's sessions are untouched — their role
    // is likewise resolved live.
    const sessionsRevoked = await invalidateOtherSessions(ctx.userId, await currentSessionTokenHash());

    await audit({
      orgId: ctx.orgId,
      actorRef: ctx.userName,
      action: AUDIT_ACTIONS.TEAM_OWNERSHIP_TRANSFER,
      resourceRef: target.id,
      metadata: { fromUserId: ctx.userId, toUserId: target.userId, sessionsRevoked },
    });

    return jsonOk({ ok: true });
  } catch (e) {
    return handleApiError(e);
  }
}
