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

/**
 * Allowed transitions. The re-fetched payment status is the truth, so a late
 * or duplicate event can never move an attempt backwards: a refunded payment
 * never activates, and a paid attempt is activated exactly once.
 */
const NEXT: Record<AttemptStatus, readonly AttemptStatus[]> = {
  pending: ["paid", "failed", "refunded", "voided", "rejected"],
  failed: ["paid", "refunded", "voided", "rejected"],
  paid: ["refunded", "voided"],
  refunded: [],
  voided: [],
  rejected: [],
};

/** Moyasar payment status → attempt status; null = nothing to record yet. */
const toAttemptStatus = (status: string): AttemptStatus | null => {
  switch (status) {
    case "paid":
    case "captured":
      return "paid";
    case "failed":
    case "expired":
      return "failed";
    case "refunded":
      return "refunded";
    case "voided":
      return "voided";
    default:
      // initiated, authorized, verified: not a final money movement.
      return null;
  }
};

const EVENT_TYPE: Record<AttemptStatus, BillingPaymentEvent["type"] | null> = {
  pending: null,
  paid: "payment.confirmed",
  failed: "payment.failed",
  refunded: "payment.refunded",
  voided: "payment.voided",
  rejected: "payment.rejected",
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
      end.setUTCMonth(end.getUTCMonth() + 1);
      break;
    case "year":
      end.setUTCFullYear(end.getUTCFullYear() + 1);
      break;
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
  next: AttemptStatus,
  payment: MoyasarPayment,
  reason: string | null,
) =>
  db.transaction(async (tx) => {
    const [attempt] = await tx
      .select()
      .from(paymentAttempt)
      .where(eq(paymentAttempt.id, attemptId))
      .for("update");
    if (!attempt || !NEXT[attempt.status].includes(next)) return null;
    // Refund/void must concern the payment that paid this attempt.
    if (attempt.status === "paid" && attempt.providerPaymentId !== payment.id) {
      return null;
    }

    const paidAt = new Date();
    const links =
      next === "paid"
        ? await activate(tx, attempt, payment.id, paidAt)
        : undefined;

    await tx
      .update(paymentAttempt)
      .set({
        status: next,
        failureReason: reason,
        ...(next === "paid" ? { paidAt, ...links } : {}),
        ...(next === "failed" || next === "rejected"
          ? {}
          : { providerPaymentId: payment.id }),
      })
      .where(eq(paymentAttempt.id, attempt.id));

    return attempt;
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

  const status = toAttemptStatus(payment.status);
  if (!status || !payment.invoice_id) return;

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
  const next = mismatch ? "rejected" : status;
  const before = await transition(attempt.id, next, payment, mismatch);

  if (mismatch) {
    logger.warn(`[moyasar] payment ${payment.id} failed check: ${mismatch}`);
  }
  if (!before) {
    logger.info(`[moyasar] payment ${payment.id}: no change (${next})`);
    return;
  }
  logger.info(`[moyasar] attempt ${attempt.id} -> ${next}`);

  const type = EVENT_TYPE[next];
  if (type) {
    await onPaymentEvent?.({
      type,
      provider: BillingProvider.MOYASAR,
      referenceId: attempt.referenceId,
      attemptId: attempt.id,
      paymentId: payment.id,
      variantId: attempt.variantId,
      amount: payment.amount,
      currency: payment.currency,
      ...(mismatch ? { reason: mismatch } : {}),
    });
  }
};
