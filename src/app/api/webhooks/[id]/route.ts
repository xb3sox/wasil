import { NextRequest } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { handleApiError, parseBody, jsonOk, HttpError } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/guard";
import { assertSafeWebhookUrl } from "@/lib/server/ingest";
import { audit } from "@/lib/server/audit";
import { toWebhookDTO } from "@/lib/server/serialize";
import { API_ERROR_CODES, WEBHOOK_EVENTS } from "@/lib/types";

// webhook.* actions are not (yet) in AUDIT_ACTIONS — kept as literals so the
// audit log renders them consistently with the "domain.action" convention.
const AUDIT_WEBHOOK_UPDATE = "webhook.update";
const AUDIT_WEBHOOK_DELETE = "webhook.delete";

const schema = z.object({
  active: z.boolean().optional(),
  url: z.string().url().max(500).optional(),
  events: z.array(z.enum(WEBHOOK_EVENTS)).min(1).optional(),
  description: z.string().trim().max(200).nullish(),
});

/** Updates an endpoint's config — secret and URL are tenant-scoped, never regenerated here. */
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireAuth("ADMIN");
    const { id } = await params;
    const { active, url, events, description } = await parseBody(req, schema);

    const existing = await db.webhookEndpoint.findFirst({ where: { id, orgId: ctx.orgId } });
    if (!existing) throw new HttpError(API_ERROR_CODES.NOT_FOUND, "الويب هوك غير موجود", 404);

    // SSRF gate — updates must clear the same bar create does, or the guard is
    // bypassable by registering a safe URL then PATCHing it to an internal one.
    if (url !== undefined) assertSafeWebhookUrl(url);

    const data: { active?: boolean; url?: string; events?: string; description?: string | null } = {};
    if (active !== undefined) data.active = active;
    if (url !== undefined) data.url = url;
    if (events !== undefined) data.events = JSON.stringify([...new Set(events)]);
    if (description !== undefined) data.description = description;

    const webhook = await db.webhookEndpoint.update({ where: { id: existing.id }, data });
    await audit({
      orgId: ctx.orgId, actorRef: ctx.userName, action: AUDIT_WEBHOOK_UPDATE, resourceRef: webhook.id,
      metadata: { active: data.active, url: data.url, events: data.events },
    });
    return jsonOk({ webhook: toWebhookDTO(webhook) });
  } catch (e) {
    return handleApiError(e);
  }
}

/** Deletes an endpoint permanently (recreate + re-share secret to restore). */
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireAuth("ADMIN");
    const { id } = await params;
    const existing = await db.webhookEndpoint.findFirst({ where: { id, orgId: ctx.orgId } });
    if (!existing) throw new HttpError(API_ERROR_CODES.NOT_FOUND, "الويب هوك غير موجود", 404);

    await db.webhookEndpoint.delete({ where: { id: existing.id } });
    await audit({ orgId: ctx.orgId, actorRef: ctx.userName, action: AUDIT_WEBHOOK_DELETE, resourceRef: existing.id, metadata: { url: existing.url } });
    return jsonOk({ ok: true });
  } catch (e) {
    return handleApiError(e);
  }
}
