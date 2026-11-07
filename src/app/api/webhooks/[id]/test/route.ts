import { NextRequest } from "next/server";
import { handleApiError, jsonOk } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/guard";
import { testWebhook } from "@/lib/server/integrations";
import { audit } from "@/lib/server/audit";

// webhook.* actions are not (yet) in AUDIT_ACTIONS — kept as literals so the
// audit log renders them consistently with the "domain.action" convention.
const AUDIT_WEBHOOK_TEST = "webhook.test";

/**
 * Fires a one-off signed `ping` event at the endpoint and reports the HTTP
 * status. testWebhook() (lib/server/integrations.ts) owns the delivery
 * details: 5s timeout, HMAC signature, and the same failCount bookkeeping as
 * real deliveries. The URL itself was SSRF-validated at create/update time
 * (assertSafeWebhookUrl) and cannot be changed without re-passing that gate.
 *
 * The frontend "Send test" button (settings IntegrationsTab) renders
 * `HTTP <status>` from this response — status 0 means transport failure
 * (timeout/DNS/connection refused), never a real HTTP code.
 */
export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireAuth("ADMIN");
    const { id } = await params;
    const status = await testWebhook(ctx.orgId, id);
    await audit({
      orgId: ctx.orgId,
      actorRef: ctx.userName,
      action: AUDIT_WEBHOOK_TEST,
      resourceRef: id,
      metadata: { status },
    });
    return jsonOk({ ok: status >= 200 && status < 300, status });
  } catch (e) {
    return handleApiError(e);
  }
}
