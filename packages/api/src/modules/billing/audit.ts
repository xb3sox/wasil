import { eq } from "@workspace/db";
import { organization } from "@workspace/db/schema";
import { db } from "@workspace/db/server";
import { logger } from "@workspace/shared/logger";

import { recordAuditEvent } from "../audit/service";

import type { RecordAuditEventInput } from "../audit/service";
import type { BillingPaymentEvent } from "@workspace/billing-web/server";

/**
 * The audit trail is workspace-scoped, so billing for a personal (user)
 * reference is logged but not audited. A failed audit write never undoes a
 * committed payment state change.
 */
export const recordBillingAudit = async (
  input: Omit<RecordAuditEventInput, "workspaceId"> & { referenceId: string },
) => {
  const { referenceId, ...event } = input;
  try {
    const [workspace] = await db
      .select({ id: organization.id })
      .from(organization)
      .where(eq(organization.id, referenceId))
      .limit(1);
    if (!workspace) return;
    await recordAuditEvent({ ...event, workspaceId: workspace.id });
  } catch (error) {
    logger.error(`[billing] audit ${input.action} failed: ${String(error)}`);
  }
};

export const auditPaymentEvent = (event: BillingPaymentEvent) =>
  recordBillingAudit({
    referenceId: event.referenceId,
    actorType: "webhook",
    action: `billing.${event.type}`,
    resourceType: "payment_attempt",
    resourceId: event.attemptId,
    diff: {
      provider: event.provider,
      paymentId: event.paymentId,
      variantId: event.variantId,
      amount: event.amount,
      currency: event.currency,
      ...(event.reason ? { reason: event.reason } : {}),
    },
  });
