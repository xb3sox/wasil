import { and, eq } from "@workspace/db";
import {
  customer,
  order,
  paymentAttempt,
  subscription,
} from "@workspace/db/schema";
import { db } from "@workspace/db/server";
import { logger } from "@workspace/shared/logger";

import { BillingProvider } from "../types";
import { fetchInvoice, fetchPayment, MoyasarNotFoundError } from "./api";

import type { BillingPaymentEvent } from "../types";
import type { MoyasarInvoice, MoyasarPayment } from "./api";
import type { SelectPaymentAttempt } from "@workspace/db/schema";

type AttemptStatus = SelectPaymentAttempt["status"];
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

type Outcome = "paid" | "failed" | "refunded" | "voided";

/**
 * Moyasar payment status → outcome; null = not a final money movement
 * (initiated, authorized, captured, verified). Hosted invoices are captured
 * automatically, so `paid` with nothing refunded is the only grant.
 */
const toOutcome = (payment: MoyasarPayment): Outcome | null => {
  switch (payment.status) {
    case "paid":
      return (payment.refunded ?? 0) > 0 ? "refunded" : "paid";
    case "failed":
    case "expired":
      return "failed";
    case "refunded":
      return "refunded";
    case "voided":
      return "voided";
    default:
      return null;
  }
};

interface Decision {
  next: AttemptStatus;
  type: BillingPaymentEvent["type"];
  reason: string | null;
}

/**
 * The attempt is the invoice; an invoice can see several payments. Only the
 * payment that paid it can refund or void it. Until it is paid, a failed,
 * refunded, voided or rejected payment leaves it payable by the next one.
 * Re-delivery of the same payment and outcome is a no-op, so the period is
 * granted exactly once and never moves backwards.
 */
const decide = (
  attempt: SelectPaymentAttempt,
  outcome: Outcome,
  paymentId: string,
  mismatch: string | null,
): Decision | null => {
  if (attempt.status === "refunded" || attempt.status === "voided") return null;

  if (attempt.status === "paid") {
    if (attempt.providerPaymentId !== paymentId) {
      if (outcome === "paid" && !mismatch) {
        logger.warn(
          `[moyasar] second paid payment ${paymentId} on paid attempt ${attempt.id}`,
        );
      }
      return null;
    }
    if (mismatch || (outcome !== "refunded" && outcome !== "voided")) {
      return null;
    }
    return { next: outcome, type: `payment.${outcome}`, reason: null };
  }

  const decision: Decision = mismatch
    ? { next: "rejected", type: "payment.rejected", reason: mismatch }
    : outcome === "paid"
      ? { next: "paid", type: "payment.confirmed", reason: null }
      : {
          next: "failed",
          type: `payment.${outcome}`,
          reason: outcome === "failed" ? null : outcome,
        };

  if (
    attempt.status === decision.next &&
    attempt.providerPaymentId === paymentId
  ) {
    return null;
  }
  return decision;
};

/** Calendar months, clamped: Jan 31 + 1 month = Feb 28/29, not Mar 3. */
const addMonths = (start: Date, months: number) => {
  const end = new Date(start);
  end.setUTCDate(1);
  end.setUTCMonth(end.getUTCMonth() + months);
  const lastDay = new Date(
    Date.UTC(end.getUTCFullYear(), end.getUTCMonth() + 1, 0),
  ).getUTCDate();
  end.setUTCDate(Math.min(start.getUTCDate(), lastDay));
  return end;
};

export const addInterval = (start: Date, interval: string) => {
  const end = new Date(start);
  switch (interval) {
    case "day":
      end.setUTCDate(end.getUTCDate() + 1);
      break;
    case "week":
      end.setUTCDate(end.getUTCDate() + 7);
      break;
    case "month":
      return addMonths(start, 1);
    case "year":
      return addMonths(start, 12);
    default:
      throw new Error(`Unsupported interval: ${interval}`);
  }
  return end;
};

/**
 * Server-side checks of Moyasar's own records against the pending attempt.
 * The invoice id stored at checkout is what binds the payment to a tenant;
 * metadata is a second check and must never point at another attempt.
 */
const findMismatch = (
  attempt: SelectPaymentAttempt,
  payment: MoyasarPayment,
  invoice: MoyasarInvoice,
): string | null => {
  if (invoice.id !== attempt.providerInvoiceId) return "invoice";
  if (payment.amount !== attempt.amount || invoice.amount !== attempt.amount) {
    return "amount";
  }
  if (
    payment.currency?.toUpperCase() !== attempt.currency ||
    invoice.currency?.toUpperCase() !== attempt.currency
  ) {
    return "currency";
  }
  for (const metadata of [invoice.metadata, payment.metadata]) {
    if (!metadata) continue;
    if (
      (metadata.attemptId !== undefined && metadata.attemptId !== attempt.id) ||
      (metadata.referenceId !== undefined &&
        metadata.referenceId !== attempt.referenceId) ||
      (metadata.variantId !== undefined &&
        metadata.variantId !== attempt.variantId)
    ) {
      return "metadata";
    }
  }
  return null;
};

const getOrCreateCustomer = async (tx: Tx, referenceId: string) => {
  await tx
    .insert(customer)
    .values({
      referenceId,
      // Moyasar has no customer object; the tenant id is the stable key.
      externalId: referenceId,
      provider: BillingProvider.MOYASAR,
    })
    .onConflictDoNothing();
  const [row] = await tx
    .select()
    .from(customer)
    .where(
      and(
        eq(customer.referenceId, referenceId),
        eq(customer.provider, BillingProvider.MOYASAR),
      ),
    );
  if (!row) throw new Error("customer upsert failed");
  return row;
};

/** Grants the purchased period. Runs once, inside the attempt's row lock. */
const activate = async (
  tx: Tx,
  attempt: SelectPaymentAttempt,
  paymentId: string,
  paidAt: Date,
) => {
  const { id: customerId } = await getOrCreateCustomer(tx, attempt.referenceId);

  if (!attempt.interval) {
    const [row] = await tx
      .insert(order)
      .values({
        customerId,
        externalId: paymentId,
        variantId: attempt.variantId,
        status: "succeeded",
        store: BillingProvider.MOYASAR,
      })
      .returning({ id: order.id });
    return { orderId: row?.id ?? null, subscriptionId: null };
  }

  // One subscription-like row per paid period; the renewal slice extends it.
  const [row] = await tx
    .insert(subscription)
    .values({
      customerId,
      externalId: attempt.id,
      variantId: attempt.variantId,
      status: "active",
      store: BillingProvider.MOYASAR,
      periodStartsAt: paidAt,
      periodEndsAt: addInterval(paidAt, attempt.interval),
    })
    .returning({ id: subscription.id });
  return { orderId: null, subscriptionId: row?.id ?? null };
};

const transition = (
  attemptId: string,
  outcome: Outcome,
  payment: MoyasarPayment,
  mismatch: string | null,
) =>
  db.transaction(async (tx) => {
    const [attempt] = await tx
      .select()
      .from(paymentAttempt)
      .where(eq(paymentAttempt.id, attemptId))
      .for("update");
    if (!attempt) return null;
    const decision = decide(attempt, outcome, payment.id, mismatch);
    if (!decision) return null;

    const paidAt = new Date();
    const links =
      decision.next === "paid"
        ? await activate(tx, attempt, payment.id, paidAt)
        : {};

    await tx
      .update(paymentAttempt)
      .set({
        status: decision.next,
        // The payment behind the current status (the paying one once paid).
        providerPaymentId: payment.id,
        failureReason: decision.reason,
        ...(decision.next === "paid" ? { paidAt, ...links } : {}),
      })
      .where(eq(paymentAttempt.id, attempt.id));

    return { attempt, decision };
  });

/**
 * Applies one authenticated webhook. Nothing from the webhook body is trusted
 * beyond the payment id: status, amount, currency and invoice come from
 * Moyasar's API with our secret key.
 */
export const processPayment = async (
  paymentId: string,
  onPaymentEvent?: (event: BillingPaymentEvent) => Promise<void> | void,
) => {
  let payment: MoyasarPayment;
  try {
    payment = await fetchPayment(paymentId);
  } catch (error) {
    if (error instanceof MoyasarNotFoundError) {
      logger.warn(`[moyasar] payment ${paymentId} not found, ignoring`);
      return;
    }
    throw error;
  }

  const outcome = toOutcome(payment);
  if (!outcome || !payment.invoice_id) return;

  const [attempt] = await db
    .select()
    .from(paymentAttempt)
    .where(
      and(
        eq(paymentAttempt.provider, BillingProvider.MOYASAR),
        eq(paymentAttempt.providerInvoiceId, payment.invoice_id),
      ),
    );
  if (!attempt) {
    logger.warn(`[moyasar] payment ${payment.id} has no checkout, ignoring`);
    return;
  }

  let invoice: MoyasarInvoice;
  try {
    invoice = await fetchInvoice(payment.invoice_id);
  } catch (error) {
    if (!(error instanceof MoyasarNotFoundError)) throw error;
    invoice = { id: "", status: "", amount: -1, currency: "" };
  }

  const mismatch = findMismatch(attempt, payment, invoice);
  if (mismatch) {
    logger.warn(`[moyasar] payment ${payment.id} failed check: ${mismatch}`);
  }

  const result = await transition(attempt.id, outcome, payment, mismatch);
  if (!result) {
    logger.info(`[moyasar] payment ${payment.id}: no change (${outcome})`);
    return;
  }
  const { decision } = result;
  logger.info(`[moyasar] attempt ${attempt.id} -> ${decision.next}`);

  await onPaymentEvent?.({
    type: decision.type,
    provider: BillingProvider.MOYASAR,
    referenceId: attempt.referenceId,
    attemptId: attempt.id,
    paymentId: payment.id,
    variantId: attempt.variantId,
    amount: payment.amount,
    currency: payment.currency,
    ...(decision.reason ? { reason: decision.reason } : {}),
  });
};
