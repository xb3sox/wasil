import { eq } from "@workspace/db";
import { organization } from "@workspace/db/schema";
import { db } from "@workspace/db/server";
import { logger } from "@workspace/shared/logger";

import { recordAuditEvent } from "../audit/service";

import type { AuditTx, RecordAuditEventInput } from "../audit/service";
import type {
  BillingPaymentEvent,
  BillingTx,
} from "@workspace/billing-web/server";

type BillingAuditInput = Omit<RecordAuditEventInput, "workspaceId"> & {
  referenceId: string;
};

/**
 * The audit trail is workspace-scoped, so billing for a personal (user)
 * reference is logged but not audited.
 */
const writeBillingAudit = async (input: BillingAuditInput, tx: AuditTx) => {
  const { referenceId, ...event } = input;
  const [workspace] = await tx
    .select({ id: organization.id })
    .from(organization)
    .where(eq(organization.id, referenceId))
    .limit(1);
  if (!workspace) return;
  await recordAuditEvent({ ...event, workspaceId: workspace.id }, tx);
};

/** Checkout creation: best effort, the provider checkout already exists. */
export const recordBillingAudit = async (input: BillingAuditInput) => {
  try {
    await db.transaction((tx) => writeBillingAudit(input, tx));
  } catch (error) {
    logger.error(`[billing] audit ${input.action} failed: ${String(error)}`);
  }
};

/**
 * Payment state changes: written in the payment's own transaction, so a
 * failed audit write rolls the change back and the webhook (or the
 * reconciliation pass) is retried. Same actions on both paths; the actor
 * says which one saw it.
 */
export const auditPaymentEvent = (event: BillingPaymentEvent, tx: BillingTx) =>
  writeBillingAudit(
    {
      referenceId: event.referenceId,
      actorType: event.source === "reconcile" ? "system" : "webhook",
      action: `billing.${event.type}`,
      resourceType: "payment_attempt",
      resourceId: event.attemptId,
      diff: {
        provider: event.provider,
        paymentId: event.paymentId,
        variantId: event.variantId,
        amount: event.amount,
        currency: event.currency,
        ...(event.refundedTotal !== undefined
          ? { refundedTotal: event.refundedTotal }
          : {}),
        ...(event.periodEffect ? { periodEffect: event.periodEffect } : {}),
        ...(event.occurredAt ? { occurredAt: event.occurredAt } : {}),
        ...(event.source ? { source: event.source } : {}),
        ...(event.reason ? { reason: event.reason } : {}),
      },
    },
    tx,
  );
