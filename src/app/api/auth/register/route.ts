import { NextRequest } from "next/server";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { handleApiError, parseBody, jsonOk, HttpError } from "@/lib/server/http";
import { createSession, hashPassword, slugify } from "@/lib/server/auth";
import { rateLimit, clientIp } from "@/lib/server/ratelimit";
import { API_ERROR_CODES } from "@/lib/types";
import { PLANS } from "@/lib/plans";
import { audit, AUDIT_ACTIONS } from "@/lib/server/audit";

const schema = z.object({
  email: z.string().email().max(200),
  password: z.string().min(8).max(200),
  name: z.string().min(1).max(120),
  orgName: z.string().min(1).max(160).optional(),
  inviteToken: z.string().max(200).optional(),
});

export async function POST(req: NextRequest) {
  try {
    const rl = rateLimit(`register:${clientIp(req)}`, 8, 10 * 60_000);
    if (!rl.ok) throw new HttpError(API_ERROR_CODES.RATE_LIMIT, "عدد كبير من المحاولات — انتظر قليلًا ثم أعد المحاولة", 429);

    const data = await parseBody(req, schema);
    const email = data.email.toLowerCase();
    const existing = await db.user.findUnique({ where: { email } });
    if (existing) throw new HttpError(API_ERROR_CODES.CONFLICT, "هذا البريد مستخدم مسبقًا", 409);

    // Atomic signup: user + org + membership land together or not at all.
    const result = await db.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: { email, name: data.name, passwordHash: hashPassword(data.password) },
      });

      let orgId: string | null = null;
      if (data.orgName) {
        const org = await tx.organization.create({
          data: { name: data.orgName, slug: slugify(data.orgName), plan: "TRIAL" },
        });
        await tx.membership.create({ data: { userId: user.id, orgId: org.id, role: "OWNER" } });
        orgId = org.id;
      }

      // Optional invite acceptance — invalid/unknown tokens are ignored silently
      // (registration must not fail because of a stale invite link). The invite
      // is bound to the invited email: a token forwarded to a different address
      // must not grant membership (documented contract in team settings UI).
      if (data.inviteToken) {
        const invite = await tx.invite.findUnique({
          where: { token: data.inviteToken },
          include: { org: true },
        });
        if (invite && invite.status === "PENDING" && invite.org && invite.email.toLowerCase() === email) {
          try {
            // The cap was enforced when the invite was CREATED — a stale invite
            // accepted months later could push membership past the plan limit
            // (cap only counts memberships, pending invites re-checked at
            // invite time). Fail soft: registration always succeeds; a
            // cap-exceeded acceptance is skipped so the admin can re-invite.
            const memberCount = await tx.membership.count({ where: { orgId: invite.orgId } });
            const cap = PLANS[(invite.org.plan as keyof typeof PLANS) ?? "TRIAL"]?.members ?? PLANS.TRIAL.members;
            if (memberCount < cap) {
              await tx.membership.create({ data: { userId: user.id, orgId: invite.orgId, role: invite.role } });
              await tx.invite.update({ where: { id: invite.id }, data: { status: "ACCEPTED" } });
            }
          } catch (err) {
            // Already a member (userId_orgId unique) — accept silently.
            if (!(err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002")) throw err;
          }
        }
      }

      return { user, orgId };
    }).catch((err) => {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
        // Distinguish the user-email collision from a (rare) org-slug collision.
        const target = Array.isArray(err.meta?.target)
          ? err.meta.target.join(",")
          : String((err.meta as { target?: unknown } | null)?.target ?? "");
        if (target.includes("email")) throw new HttpError(API_ERROR_CODES.CONFLICT, "هذا البريد مستخدم مسبقًا", 409);
        throw new HttpError(API_ERROR_CODES.CONFLICT, "تعذر إنشاء الحساب — تعارض في المعرف، أعد المحاولة", 409);
      }
      throw err;
    });

    // Audit runs after the transaction (audit() uses the global db client).
    if (result.orgId) {
      await audit({ orgId: result.orgId, actorRef: result.user.email, action: AUDIT_ACTIONS.ORG_UPDATE, metadata: { created: true } });
    }

    const token = await createSession(result.user.id);
    return jsonOk({
      user: { id: result.user.id, email: result.user.email, name: result.user.name, locale: result.user.locale },
      token,
    });
  } catch (e) {
    return handleApiError(e);
  }
}
