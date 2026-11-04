import { NextRequest } from "next/server";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { db } from "@/lib/db";
import { handleApiError, parseBody, jsonOk, HttpError } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/guard";
import { assertSafeWebhookUrl } from "@/lib/server/ingest";
import { audit } from "@/lib/server/audit";
import { toWebhookDTO } from "@/lib/server/serialize";
import { encryptField } from "@/lib/server/crypto";
import { API_ERROR_CODES, WEBHOOK_EVENTS } from "@/lib/types";

// webhook.* actions are not (yet) in AUDIT_ACTIONS — kept as literals so the
// audit log renders them consistently with the "domain.action" convention.
const AUDIT_WEBHOOK_CREATE = "webhook.create";

const MAX_ACTIVE_WEBHOOKS = 10;

const schema = z.object({
  url: z.string().url().max(500),
  events: z.array(z.enum(WEBHOOK_EVENTS)).min(1),
  description: z.string().trim().max(200).optional(),
});

/** Lists the org's webhook endpoints — events parsed, secret never exposed. */
export async function GET() {
  try {
    const ctx = await requireAuth("ADMIN");
    const rows = await db.webhookEndpoint.findMany({
      where: { orgId: ctx.orgId },
      orderBy: { createdAt: "desc" },
    });
    return jsonOk({ webhooks: rows.map(toWebhookDTO) });
  } catch (e) {
    return handleApiError(e);
  }
}

/** Registers a webhook endpoint — the signing secret is returned exactly once. */
export async function POST(req: NextRequest) {
  try {
    const ctx = await requireAuth("ADMIN");
    const { url, events, description } = await parseBody(req, schema);
    // SSRF gate: the URL is stored and later dereferenced by the SERVER on
    // every matching event — localhost/private/metadata targets must never be
    // registrable (see assertSafeWebhookUrl for the exact policy).
    assertSafeWebhookUrl(url);

    // The raw secret is shown to the admin EXACTLY once, here — it is stored
    // encrypted at rest (encryptField) and only decrypted inside the signing
    // path (lib/server/integrations.ts).
    const rawSecret = `whsec_${randomBytes(24).toString("hex")}`;

    // Quota TOCTOU: the count-check and the create run inside one transaction
    // (SQLite serializes writes) so N concurrent creates can't all pass the
    // cap check and overshoot MAX_ACTIVE_WEBHOOKS.
    const webhook = await db.$transaction(async (tx) => {
      const activeCount = await tx.webhookEndpoint.count({ where: { orgId: ctx.orgId, active: true } });
      if (activeCount >= MAX_ACTIVE_WEBHOOKS) {
        throw new HttpError(API_ERROR_CODES.QUOTA, "وصلت الحد الأقصى لعدد الويب هوكس", 429);
      }
      return tx.webhookEndpoint.create({
        data: {
          orgId: ctx.orgId,
          url,
          events: JSON.stringify([...new Set(events)]),
          description,
          secret: encryptField(rawSecret),
        },
      });
    });
    await audit({ orgId: ctx.orgId, actorRef: ctx.userName, action: AUDIT_WEBHOOK_CREATE, resourceRef: webhook.id, metadata: { url, events } });
    return jsonOk({ webhook: toWebhookDTO(webhook), secret: rawSecret }, { status: 201 });
  } catch (e) {
    return handleApiError(e);
  }
}
