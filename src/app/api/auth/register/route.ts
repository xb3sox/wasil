import { NextRequest } from "next/server";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { handleApiError, parseBody, jsonOk, HttpError } from "@/lib/server/http";
import { createSession, hashPassword, slugify, createEmailToken, baseUrl } from "@/lib/server/auth";
import { sha256Field } from "@/lib/server/crypto";
import { rateLimitAsync } from "@/lib/server/ratelimit-async";
import { clientIp } from "@/lib/server/ratelimit";
import { DEMO_MODE } from "@/lib/server/config";
import { tplVerifyEmail, sendEmailSafe } from "@/lib/server/email";
import { API_ERROR_CODES } from "@/lib/types";
import { PLANS } from "@/lib/plans";
import { audit, AUDIT_ACTIONS } from "@/lib/server/audit";
import { logError } from "@/lib/server/logger";
import { emitAnalyticsEvent } from "@/lib/server/analytics-events";

const schema = z.object({
  email: z.string().email().max(200),
  password: z.string().min(8).max(200),
  name: z.string().min(1).max(120),
  orgName: z.string().min(1).max(160).optional(),
  inviteToken: z.string().max(200).optional(),
});

export async function POST(req: NextRequest) {
  try {
    const rl = await rateLimitAsync(`register:${clientIp(req)}`, 8, 10 * 60_000);
    if (!rl.ok) throw new HttpError(API_ERROR_CODES.RATE_LIMIT, "عدد كبير من المحاولات — انتظر قليلًا ثم أعد المحاولة", 429);

    const data = await parseBody(req, schema);
    const email = data.email.toLowerCase();
    const existing = await db.user.findUnique({ where: { email } });
    if (existing) throw new HttpError(API_ERROR_CODES.CONFLICT, "هذا البريد مستخدم مسبقًا", 409);

    // Invite expiry gate: a PENDING invite past its 7-day TTL is dead — reject
    // the acceptance explicitly (the invitee must request a fresh invite).
    // Unknown tokens / email mismatches keep the legacy silent-skip contract.
    if (data.inviteToken) {
      // Hash-at-rest (SEC-1): look up by sha256(token) — raw invite tokens
      // are never stored, so a leaked db file yields no usable invite links.
      const stale = await db.invite.findUnique({ where: { tokenHash: sha256Field(data.inviteToken) } });
      if (
        stale &&
        stale.status === "PENDING" &&
        stale.expiresAt &&
        stale.expiresAt.getTime() < Date.now()
      ) {
        throw new HttpError(API_ERROR_CODES.VALIDATION, "انتهت صلاحية الدعوة — اطلب دعوة جديدة من مسؤول الفريق", 400);
      }
    }

    // Atomic signup: user + org + membership land together or not at all.
    const result = await db.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email,
          name: data.name,
          passwordHash: await hashPassword(data.password),
          // Demo mode skips email verification (no mailer in sandbox); real
          // signups verify via the emailed link.
          emailVerified: DEMO_MODE ? new Date() : null,
        },
      });

      let orgId: string | null = null;
      if (data.orgName) {
        // Slug-conflict retry: slugify already appends a time-derived suffix, so
        // a collision is rare — but concurrent signups with identical names can
        // land in the same millisecond. On P2002(slug) regenerate the suffix and
        // retry up to 3 times before surfacing the conflict.
        let org: { id: string } | null = null;
        for (let attempt = 0; attempt < 3 && !org; attempt++) {
          try {
            const created = await tx.organization.create({
              data: {
                name: data.orgName,
                // First attempt keeps the canonical slug; retries mix the
                // attempt counter into the hash input so the suffix changes.
                slug: attempt === 0 ? slugify(data.orgName) : slugify(`${data.orgName} ${attempt}`),
                plan: "TRIAL",
                // 14-day trial clock starts at signup; chatQuotaViolation blocks
                // AI turns once it passes (demo orgs run paid plans, unaffected).
                trialEndsAt: new Date(Date.now() + 14 * 24 * 3600 * 1000),
              },
              select: { id: true },
            });
            org = created;
          } catch (err) {
            const target = err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002"
              ? String((err.meta as { target?: unknown } | null)?.target ?? "")
              : "";
            const isSlugConflict = err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002" && target.includes("slug");
            if (!isSlugConflict || attempt === 2) throw err;
          }
        }
        if (!org) throw new HttpError(API_ERROR_CODES.CONFLICT, "تعذر إنشاء المساحة — تعارض في المعرف، أعد المحاولة", 409);
        await tx.membership.create({ data: { userId: user.id, orgId: org.id, role: "OWNER" } });
        orgId = org.id;
      }

      // Optional invite acceptance — invalid/unknown tokens are ignored silently
      // (registration must not fail because of a stale invite link). The invite
      // is bound to the invited email: a token forwarded to a different address
      // must not grant membership (documented contract in team settings UI).
      if (data.inviteToken) {
        const invite = await tx.invite.findUnique({
          where: { tokenHash: sha256Field(data.inviteToken) },
          include: { org: true },
        });
        // Expired PENDING invites are rejected up-front above; this re-check is
        // defense-in-depth for the invite lapsing between the gate and here.
        const inviteExpired = !!invite?.expiresAt && invite.expiresAt.getTime() < Date.now();
        if (invite && invite.status === "PENDING" && !inviteExpired && invite.org && invite.email.toLowerCase() === email) {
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
      // Funnel event (ISSUE-110 phase 7): registration is a single-step form
      // (user + org in one transaction), so `signup_started` has no separate
      // observable moment without a schema change (orgId is NOT NULL) — the
      // signup step of the funnel is this `signup_completed` row.
      await emitAnalyticsEvent({ orgId: result.orgId, eventType: "signup_completed", entityRef: result.user.id });
    }

    // D30 (ISSUE-115): the session lives in the httpOnly cookie ONLY — the
    // raw token is never echoed in the body (XSS-readable credential).
    await createSession(result.user.id, req.headers.get("user-agent"));
    // Verification email — fire-and-forget, never blocks or fails signup.
    if (!DEMO_MODE) {
      try {
        const verifyToken = await createEmailToken(result.user.id, "VERIFY", 48 * 3600 * 1000);
        const link = `${await baseUrl()}/api/auth/verify-email?token=${verifyToken}`;
        sendEmailSafe(result.user.email, tplVerifyEmail(link, result.user.locale === "en" ? "en" : "ar"));
      } catch (err) {
        logError("[register] verification email skipped", { err });
      }
    }
    return jsonOk({
      user: {
        id: result.user.id,
        email: result.user.email,
        name: result.user.name,
        locale: result.user.locale,
        emailVerified: !!result.user.emailVerified,
        twoFactorEnabled: false,
        isPlatformAdmin: false,
      },
    });
  } catch (e) {
    return handleApiError(e);
  }
}
