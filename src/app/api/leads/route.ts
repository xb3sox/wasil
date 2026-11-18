import { NextRequest } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { handleApiError, parseBody, jsonOk, HttpError } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/guard";
import { toLeadDTO } from "@/lib/server/serialize";
import { audit, AUDIT_ACTIONS } from "@/lib/server/audit";
import { createNotifications, emitWebhooks } from "@/lib/server/integrations";
import { API_ERROR_CODES } from "@/lib/types";

// Page size + one extra row so `hasMore` can be derived without a count query.
const PAGE_SIZE = 200;

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireAuth("SUPPORT_AGENT");
    const sp = req.nextUrl.searchParams;
    // Enum-bounded status + length-capped q — unvalidated query params went
    // straight into the where-clause (contract inconsistency with the
    // conversations GET, which bounds both).
    const statusRaw = sp.get("status") ?? undefined;
    const status = statusRaw && ["NEW", "QUALIFIED", "CONTACTED", "CONVERTED", "LOST"].includes(statusRaw) ? statusRaw : undefined;
    const q = (sp.get("q") ?? "").trim().slice(0, 100);
    // Server-scoped lookup (ISSUE-046.5): the inbox details pane requests only
    // the selected conversation's rows — same hygiene as `q` (trim + cap).
    const conversationId = (sp.get("conversationId") ?? "").trim().slice(0, 64);
    // Row-count cursor for the leads "load more" button (see listPage()).
    const offsetRaw = Number(sp.get("offset") ?? "0");
    const offset = Number.isInteger(offsetRaw) && offsetRaw > 0 && offsetRaw <= 100000 ? offsetRaw : 0;
    const rows = await db.lead.findMany({
      where: {
        orgId: ctx.orgId,
        ...(status ? { status } : {}),
        ...(conversationId ? { conversationId } : {}),
        // Belt-and-suspenders playground isolation (ISSUE-110 phase 1): the
        // engine stopped creating playground rows, so this filter only guards
        // databases that accumulated them under pre-fix code — keeps the CRM
        // surface clean even then. Manual leads may have NO conversation —
        // they stay visible (the filter only drops PLAYGROUND-linked rows).
        AND: [{ OR: [{ conversationId: null }, { conversation: { channel: { not: "PLAYGROUND" } } }] }],
        // Text search across the lead's visible fields — the UI search box
        // sends `q` and expects server-side filtering.
        ...(q
          ? {
              OR: [
                { name: { contains: q } },
                { phone: { contains: q } },
                { email: { contains: q } },
                { interest: { contains: q } },
              ],
            }
          : {}),
      },
      include: { assignedTo: { select: { name: true } } },
      orderBy: { createdAt: "desc" },
      take: PAGE_SIZE + 1,
      ...(offset ? { skip: offset } : {}),
    });
    // take+1 probe: hasMore without a second COUNT query; slice BEFORE mapping.
    const hasMore = rows.length > PAGE_SIZE;
    const page = rows.slice(0, PAGE_SIZE);
    return jsonOk({ leads: page.map(toLeadDTO), hasMore });
  } catch (e) {
    return handleApiError(e);
  }
}

const createSchema = z.object({
  name: z.string().min(1).max(160),
  phone: z.string().max(40).optional(),
  email: z.string().max(200).optional(),
  interest: z.string().max(500).optional(),
  // min(1): empty string would skip the tenant check below and surface a raw
  // FK 500 — zod rejects it as a clean 400.
  conversationId: z.string().min(1).max(64).optional(),
});

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireAuth("SUPPORT_AGENT");
    const data = await parseBody(req, createSchema);
    if (data.conversationId) {
      // Tenant check: the referenced conversation must belong to this org.
      const conv = await db.conversation.findFirst({ where: { id: data.conversationId, orgId: ctx.orgId } });
      if (!conv) throw new HttpError(API_ERROR_CODES.VALIDATION, "المحادثة غير موجودة", 400);
    }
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
    createNotifications(ctx.orgId, [{ type: "LEAD", title: `عميل محتمل جديد: ${lead.name}`, body: lead.phone ?? lead.email ?? undefined, resourceRef: lead.id }]);
    emitWebhooks(ctx.orgId, "lead.created", { leadId: lead.id, name: lead.name, phone: lead.phone, email: lead.email, source: "MANUAL" });
    return jsonOk(toLeadDTO(lead), { status: 201 });
  } catch (e) {
    return handleApiError(e);
  }
}
