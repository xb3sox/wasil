import { NextRequest } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { handleApiError, parseBody, jsonOk } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/guard";
import { toLeadDTO } from "@/lib/server/serialize";
import { audit, AUDIT_ACTIONS } from "@/lib/server/audit";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireAuth("SUPPORT_AGENT");
    const status = req.nextUrl.searchParams.get("status");
    const leads = await db.lead.findMany({
      where: { orgId: ctx.orgId, ...(status ? { status } : {}) },
      include: { assignedTo: { select: { name: true } } },
      orderBy: { createdAt: "desc" },
      take: 200,
    });
    return jsonOk(leads.map(toLeadDTO));
  } catch (e) {
    return handleApiError(e);
  }
}

const createSchema = z.object({
  name: z.string().min(1).max(160),
  phone: z.string().max(40).optional(),
  email: z.string().max(200).optional(),
  interest: z.string().max(500).optional(),
  conversationId: z.string().max(64).optional(),
});

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireAuth("SUPPORT_AGENT");
    const data = await parseBody(req, createSchema);
    const lead = await db.lead.create({
      data: {
        orgId: ctx.orgId,
        name: data.name,
        phone: data.phone,
        email: data.email,
        interest: data.interest,
        conversationId: data.conversationId,
        status: "NEW",
        source: "MANUAL",
      },
    });
    await audit({ orgId: ctx.orgId, actorRef: ctx.userName, action: AUDIT_ACTIONS.LEAD_CREATE, resourceRef: lead.id, metadata: { manual: true } });
    return jsonOk(toLeadDTO(lead), { status: 201 });
  } catch (e) {
    return handleApiError(e);
  }
}
