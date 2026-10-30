import { NextRequest } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { handleApiError, parseBody, jsonOk, HttpError } from "@/lib/server/http";
import { createSession, hashPassword, slugify } from "@/lib/server/auth";
import { API_ERROR_CODES } from "@/lib/types";
import { audit, AUDIT_ACTIONS } from "@/lib/server/audit";

const schema = z.object({
  email: z.string().email().max(200),
  password: z.string().min(8).max(200),
  name: z.string().min(1).max(120),
  orgName: z.string().min(1).max(160).optional(),
});

export async function POST(req: NextRequest) {
  try {
    const data = await parseBody(req, schema);
    const email = data.email.toLowerCase();
    const existing = await db.user.findUnique({ where: { email } });
    if (existing) throw new HttpError(API_ERROR_CODES.CONFLICT, "هذا البريد مستخدم مسبقًا", 409);

    const user = await db.user.create({
      data: { email, name: data.name, passwordHash: hashPassword(data.password) },
    });

    if (data.orgName) {
      const org = await db.organization.create({
        data: { name: data.orgName, slug: slugify(data.orgName), plan: "TRIAL" },
      });
      await db.membership.create({ data: { userId: user.id, orgId: org.id, role: "OWNER" } });
      await audit({ orgId: org.id, actorRef: user.email, action: AUDIT_ACTIONS.ORG_UPDATE, metadata: { created: true } });
    }

    const token = await createSession(user.id);
    return jsonOk({ user: { id: user.id, email: user.email, name: user.name, locale: user.locale }, token });
  } catch (e) {
    return handleApiError(e);
  }
}
