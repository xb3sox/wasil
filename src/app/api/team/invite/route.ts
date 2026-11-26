import { NextRequest } from "next/server";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { handleApiError, parseBody, jsonOk, HttpError } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/guard";
import { rateLimit } from "@/lib/server/ratelimit";
import { getEntitlements } from "@/lib/server/usage";
import { newToken, baseUrl } from "@/lib/server/auth";
import { tplTeamInvite, sendEmailSafe } from "@/lib/server/email";
import { audit, AUDIT_ACTIONS } from "@/lib/server/audit";
import { toInviteDTO } from "@/lib/server/serialize";
import { sha256Field } from "@/lib/server/crypto";
import { logError } from "@/lib/server/logger";
import { API_ERROR_CODES } from "@/lib/types";

const schema = z.object({
  email: z.string().email().max(200),
  role: z.enum(["ADMIN", "AGENT_MANAGER", "SUPPORT_AGENT", "VIEWER"]),
});

// Invite links lapse after 7 days — enforced on accept (register route) and
// surfaced as `expired` in the team list DTO. Refreshed on every re-invite.
const INVITE_TTL_MS = 7 * 24 * 3600 * 1000;

/** Fire-and-forget invite email (deep-links ?invite=TOKEN into sign-up).
 *  ISSUE-107 P3-3: an invitee who already has a Wasil account gets the
 *  sign-in-to-accept email variant — same link, different copy (the A1
 *  accept card on /login?invite= handles the signed-in flow). */
async function sendInviteEmail(orgId: string, email: string, token: string): Promise<void> {
  try {
    const org = await db.organization.findUnique({ where: { id: orgId }, select: { name: true, locale: true } });
    if (!org) return;
    const existing = await db.user.findUnique({ where: { email }, select: { id: true } });
    const link = `${await baseUrl()}/login?invite=${token}`;
    sendEmailSafe(email, tplTeamInvite(link, org.name, org.locale === "en" ? "en" : "ar", !!existing));
  } catch (err) {
    logError("[invite] email skipped", { err });
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireAuth("ADMIN");
    // Invites are plan-quota-consuming, so runaway creation can lock an org out
    // of legit invites until revocation — rate-limit per org alongside the cap.
    const rl = rateLimit(`invite:${ctx.orgId}`, 10, 60 * 60_000);
    if (!rl.ok) throw new HttpError(API_ERROR_CODES.RATE_LIMIT, "عدد كبير من الدعوات — انتظر ساعة ثم أعد المحاولة", 429);
    const { email, role } = await parseBody(req, schema);
    const normalized = email.toLowerCase();

    const existingUser = await db.user.findUnique({ where: { email: normalized } });
    if (existingUser) {
      const existingMembership = await db.membership.findUnique({
        where: { userId_orgId: { userId: existingUser.id, orgId: ctx.orgId } },
      });
      if (existingMembership) throw new HttpError(API_ERROR_CODES.CONFLICT, "هذا العضو موجود بالفريق", 409);
    }

    const e = await getEntitlements(ctx.orgId);
    if (e.usedMembers + (await db.invite.count({ where: { orgId: ctx.orgId, status: "PENDING" } })) >= e.members) {
      throw new HttpError(API_ERROR_CODES.QUOTA, "وصلت حد أعضاء خطتك — قم بالترقية لإضافة المزيد", 429);
    }

    // Re-inviting an email that already has a PENDING invite refreshes the
    // existing token/role instead of stacking duplicates (each duplicate would
    // consume the member quota and the audit log).
    const pending = await db.invite.findFirst({
      where: { orgId: ctx.orgId, email: normalized, status: "PENDING" },
    });
    if (pending) {
      const rawToken = newToken();
      const invite = await db.invite.update({
        where: { id: pending.id },
        // Hash-at-rest (SEC-1): only sha256 lands in the DB; the raw token is
        // emailed and returned in this response exactly once.
        data: { role, tokenHash: sha256Field(rawToken), tokenPrefix: rawToken.slice(0, 8), invitedBy: ctx.userName, expiresAt: new Date(Date.now() + INVITE_TTL_MS) },
      });
      await audit({ orgId: ctx.orgId, actorRef: ctx.userName, action: AUDIT_ACTIONS.TEAM_INVITE, resourceRef: invite.id, metadata: { email: normalized, role, reinvited: true } });
      await sendInviteEmail(ctx.orgId, invite.email, rawToken);
      return jsonOk({ invite: { ...toInviteDTO(invite), token: rawToken } });
    }

    let rawToken = newToken();
    const invite = await db.invite
      .create({
        data: {
          orgId: ctx.orgId,
          email: normalized,
          role,
          tokenHash: sha256Field(rawToken),
          tokenPrefix: rawToken.slice(0, 8),
          invitedBy: ctx.userName,
          expiresAt: new Date(Date.now() + INVITE_TTL_MS),
        },
      })
      .catch(async (err) => {
        // Two concurrent invites for the same email raced the pending-check —
        // the @@unique([orgId,email]) constraint arbitrates: refresh the row
        // that won instead of failing the request.
        if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
          const winner = await db.invite.findUnique({
            where: { orgId_email: { orgId: ctx.orgId, email: normalized } },
          });
          if (winner) {
            rawToken = newToken();
            return db.invite.update({
              where: { id: winner.id },
              data: {
                role,
                tokenHash: sha256Field(rawToken),
                tokenPrefix: rawToken.slice(0, 8),
                invitedBy: ctx.userName,
                status: "PENDING",
                expiresAt: new Date(Date.now() + INVITE_TTL_MS),
              },
            });
          }
        }
        throw err;
      });
    await audit({ orgId: ctx.orgId, actorRef: ctx.userName, action: AUDIT_ACTIONS.TEAM_INVITE, resourceRef: invite.id, metadata: { email: normalized, role } });
    await sendInviteEmail(ctx.orgId, invite.email, rawToken);
    return jsonOk({ invite: { ...toInviteDTO(invite), token: rawToken } });
  } catch (e) {
    return handleApiError(e);
  }
}
