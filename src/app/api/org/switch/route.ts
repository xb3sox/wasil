import { NextRequest } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { handleApiError, parseBody, jsonOk, HttpError } from "@/lib/server/http";
import { requireUser } from "@/lib/server/guard";
import { setActiveOrg } from "@/lib/server/auth";
import { API_ERROR_CODES } from "@/lib/types";

const schema = z.object({ orgId: z.string().min(1).max(64) });

export async function POST(req: NextRequest) {
  try {
    const user = await requireUser();
    const { orgId } = await parseBody(req, schema);
    const membership = await db.membership.findUnique({
      where: { userId_orgId: { userId: user.id, orgId } },
    });
    if (!membership) throw new HttpError(API_ERROR_CODES.FORBIDDEN, "ليست عضوية لديك", 403);
    await setActiveOrg(orgId);
    return jsonOk({ ok: true });
  } catch (e) {
    return handleApiError(e);
  }
}
