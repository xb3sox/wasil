import { and, eq, max } from "@workspace/db";
import {
  customer,
  order,
  paymentAttempt,
  paymentEvent,
  subscription,
} from "@workspace/db/schema";
import { db } from "@workspace/db/server";
import { HttpStatusCode } from "@workspace/shared/constants";
import { logger } from "@workspace/shared/logger";
import { HttpException } from "@workspace/shared/utils";

import { BillingProvider } from "../types";
import { fetchInvoice, fetchPayment, MoyasarNotFoundError } from "./api";
import { classifyPayment, ledgerEventsFor, transition } from "./lifecycle";

import type {
  BillingPaymentEvent,
  BillingTx,
  PaymentEventCallback,
  PaymentEventSource,
} from "../types";
import type { MoyasarInvoice, MoyasarPayment } from "./api";
import type { LedgerEvent, PeriodEffect, Transition } from "./lifecycle";
import type {
  SelectPaymentAttempt,
  SelectPaymentEvent,
} from "@workspace/db/schema";

type Tx = BillingTx;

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

/**
 * Ends the period this attempt paid for, now: the subscription row becomes
 * `canceled` with its end moved to `at` (entitlements read it on the next
 * request and fall back to free limits); a one-time order becomes `refunded`.
 * Nothing else is deleted.
 */
const endPeriod = async (tx: Tx, attempt: SelectPaymentAttempt, at: Date) => {
  if (attempt.subscriptionId) {
    const [row] = await tx
      .select({ periodEndsAt: subscription.periodEndsAt })
      .from(subscription)
      .where(eq(subscription.id, attempt.subscriptionId));
    if (row) {
      await tx
        .update(subscription)
        .set({
          status: "canceled",
          periodEndsAt: row.periodEndsAt < at ? row.periodEndsAt : at,
        })
        .where(eq(subscription.id, attempt.subscriptionId));
    }
  }
  if (attempt.orderId) {
    await tx
      .update(order)
      .set({ status: "refunded" })
      .where(eq(order.id, attempt.orderId));
  }
};

const isLockNotAvailable = (error: unknown): boolean => {
  for (
    let e = error;
    e && typeof e === "object";
    e = (e as { cause?: unknown }).cause
  ) {
    if ((e as { code?: unknown }).code === "55P03") return true;
  }
  return false;
};

/** Thrown (as HTTP 409) when another delivery holds the attempt. */
export const isAttemptBusy = (error: unknown) =>
  error instanceof HttpException && error.status === HttpStatusCode.CONFLICT;

/**
 * Locks one attempt row without waiting. A concurrent holder (webhook or
 * reconciliation) makes this answer 409 at once instead of parking a pooled
 * connection behind the holder's provider calls; Moyasar retries a webhook,
 * the job retries on its next pass.
 */
export const lockAttempt = async (tx: Tx, attemptId: string) => {
  const [attempt] = await tx
    .select()
    .from(paymentAttempt)
    .where(eq(paymentAttempt.id, attemptId))
    .for("update", { noWait: true })
    .catch((error: unknown) => {
      if (isLockNotAvailable(error)) {
        throw new HttpException(HttpStatusCode.CONFLICT, {
          code: "billing:error.webhook.unhandledEvent",
        });
      }
      throw error;
    });
  return attempt ?? null;
};

const fetchInvoiceOrEmpty = async (id: string): Promise<MoyasarInvoice> => {
  try {
    return await fetchInvoice(id);
  } catch (error) {
    if (!(error instanceof MoyasarNotFoundError)) throw error;
    return { id: "", status: "", amount: -1, currency: "" };
  }
};

/** The provider's own timestamp for an event, else the time we saw it. */
const providerTime = (...values: (string | null | undefined)[]) => {
  for (const value of values) {
    if (typeof value !== "string") continue;
    const date = new Date(value);
    if (!Number.isNaN(date.getTime())) return date;
  }
  return new Date();
};

const safeAmount = (value: unknown) =>
  typeof value === "number" && Number.isInteger(value) && value >= 0
    ? value
    : 0;

const occurredAt = (event: LedgerEvent, payment: MoyasarPayment) => {
  switch (event.type) {
    case "confirmed":
      return providerTime(payment.captured_at, payment.created_at);
    case "refunded":
      return providerTime(payment.refunded_at, payment.updated_at);
    case "voided":
      return providerTime(payment.voided_at, payment.updated_at);
    default:
      return providerTime(payment.updated_at, payment.created_at);
  }
};

const periodEffectOf = (
  event: LedgerEvent,
  effect: PeriodEffect,
): BillingPaymentEvent["periodEffect"] => {
  if (event.type === "confirmed" && effect === "grant") return "granted";
  if (
    (event.type === "refunded" || event.type === "voided") &&
    effect === "end"
  ) {
    return "ended";
  }
  return "none";
};

/**
 * Whether a ledger row only imports history the attempt already reflected
 * before the ledger existed (rows written by slice 1, which had no ledger):
 * the capture of the payment that paid it, or the refund/void that made it
 * final. Those rows are recorded (reason `backfill`) but never re-audited,
 * because slice 1 already wrote their audit.
 */
const isHistorical = (
  attempt: SelectPaymentAttempt,
  payment: MoyasarPayment,
  event: LedgerEvent,
  decision: Transition | null,
) => {
  if (attempt.providerPaymentId !== payment.id) return false;
  if (event.type === "confirmed") {
    const held = attempt.status;
    return (
      held === "paid" ||
      held === "partially_refunded" ||
      held === "refunded" ||
      held === "voided"
    );
  }
  // No state change for the payment the attempt already points at: with a
  // ledger in place its rows would exist, so a new one is imported history.
  // An unusable refund total is new information and is always audited.
  return !decision && event.reason !== "refund_amount";
};

/**
 * Appends the payment's ledger rows and returns only the new ones. The unique
 * key (payment, type, refundedTotal) makes a retry, a duplicate, or the same
 * event seen again by the reconciliation job a no-op.
 *
 * Refund rows are monotonic. Moyasar's payment object exposes only the
 * cumulative `refunded` (and the latest `refunded_at`), with no per-refund
 * records (https://docs.moyasar.com/api/payments/05-refund-payment). So each
 * row is one observed total. A total at or below the highest one already
 * recorded is never written, so no zero or negative delta can appear. Two
 * refunds made between two reads land as one row holding their sum.
 */
const recordLedger = async (
  tx: Tx,
  attempt: SelectPaymentAttempt,
  payment: MoyasarPayment,
  events: LedgerEvent[],
  decision: Transition | null,
  allHistorical = false,
) => {
  const effect: PeriodEffect = decision?.effect ?? "none";
  const inserted: (SelectPaymentEvent & { historical: boolean })[] = [];
  for (const event of events) {
    let amount = safeAmount(payment.amount);
    if (event.type === "refunded") {
      // A refund row holds its own delta; the running total is refundedTotal.
      const [previous] = await tx
        .select({ total: max(paymentEvent.refundedTotal) })
        .from(paymentEvent)
        .where(
          and(
            eq(paymentEvent.provider, BillingProvider.MOYASAR),
            eq(paymentEvent.providerPaymentId, payment.id),
            eq(paymentEvent.type, "refunded"),
          ),
        );
      amount = event.refundedTotal - (previous?.total ?? 0);
      if (amount <= 0) continue;
    }
    const historical =
      allHistorical || isHistorical(attempt, payment, event, decision);
    const [row] = await tx
      .insert(paymentEvent)
      .values({
        provider: BillingProvider.MOYASAR,
        referenceId: attempt.referenceId,
        attemptId: attempt.id,
        providerPaymentId: payment.id,
        type: event.type,
        amount,
        refundedTotal: event.refundedTotal,
        currency: attempt.currency,
        periodEffect: periodEffectOf(event, effect),
        reason: historical ? "backfill" : event.reason,
        occurredAt: occurredAt(event, payment),
      })
      .onConflictDoNothing()
      .returning();
    if (row) inserted.push({ ...row, historical });
  }
  return inserted;
};

const applyTransition = async (
  tx: Tx,
  attempt: SelectPaymentAttempt,
  decision: Transition,
  paymentId: string,
) => {
  const now = new Date();
  const links =
    decision.effect === "grant"
      ? await activate(tx, attempt, paymentId, now)
      : {};
  if (decision.effect === "end") await endPeriod(tx, attempt, now);

  await tx
    .update(paymentAttempt)
    .set({
      status: decision.next,
      // The payment behind the current status (the paying one once paid).
      providerPaymentId: paymentId,
      failureReason: decision.reason,
      refundedAmount: decision.refundedAmount,
      ...(decision.effect === "grant" ? { paidAt: now, ...links } : {}),
    })
    .where(eq(paymentAttempt.id, attempt.id));
  logger.info(`[moyasar] attempt ${attempt.id} -> ${decision.next}`);
};

export interface ProcessPaymentOptions {
  onPaymentEvent?: PaymentEventCallback;
  source?: PaymentEventSource;
}

/**
 * Applies one payment's current state to its attempt. This is the ONE
 * settlement path: the webhook and the reconciliation job both call it.
 * Nothing from a webhook body is trusted beyond the payment id: status,
 * amount, refunded, currency and invoice come from Moyasar's API with our
 * secret key, fetched again while the attempt row is locked so concurrent
 * deliveries for one invoice act on the latest state in order. The ledger
 * rows and the audit callback commit in the same transaction: if either
 * fails, nothing commits and the event is retried (by Moyasar, or by the
 * job's next pass).
 */
export const processPayment = async (
  paymentId: string,
  { onPaymentEvent, source = "webhook" }: ProcessPaymentOptions = {},
) => {
  let routing: MoyasarPayment;
  try {
    routing = await fetchPayment(paymentId);
  } catch (error) {
    if (error instanceof MoyasarNotFoundError) {
      logger.warn(`[moyasar] payment ${paymentId} not found, ignoring`);
      return;
    }
    throw error;
  }
  const invoiceId = routing.invoice_id;
  if (!invoiceId) return;

  const [target] = await db
    .select({ id: paymentAttempt.id })
    .from(paymentAttempt)
    .where(
      and(
        eq(paymentAttempt.provider, BillingProvider.MOYASAR),
        eq(paymentAttempt.providerInvoiceId, invoiceId),
      ),
    );
  if (!target) {
    logger.warn(`[moyasar] payment ${paymentId} has no checkout, ignoring`);
    return;
  }

  await db.transaction(async (tx) => {
    const attempt = await lockAttempt(tx, target.id);
    if (!attempt) return;

    const payment = await fetchPayment(paymentId);
    const facts = classifyPayment(payment);
    if (!facts || payment.invoice_id !== invoiceId) {
      logger.info(`[moyasar] payment ${paymentId}: nothing to record`);
      return;
    }
    if (facts.kind === "invalid") {
      logger.warn(
        `[moyasar] payment ${payment.id} has an unusable amount/refunded total; recorded as rejected`,
      );
    }
    const invoice = await fetchInvoiceOrEmpty(invoiceId);
    const mismatch = findMismatch(attempt, payment, invoice);
    if (mismatch) {
      logger.warn(`[moyasar] payment ${payment.id} failed check: ${mismatch}`);
    }

    const decision = transition(attempt, facts, payment.id, mismatch);
    if (decision) await applyTransition(tx, attempt, decision, payment.id);

    const recorded = await recordLedger(
      tx,
      attempt,
      payment,
      ledgerEventsFor(facts, mismatch),
      decision,
    );
    if (!decision && !recorded.length) {
      logger.info(`[moyasar] payment ${payment.id}: no change`);
      return;
    }
    if (
      !decision &&
      attempt.providerPaymentId !== payment.id &&
      recorded.some((row) => row.type === "confirmed")
    ) {
      // A second capture on an already paid invoice: recorded, grants
      // nothing; the owner refunds it in the Moyasar dashboard.
      logger.warn(
        `[moyasar] second captured payment ${payment.id} on attempt ${attempt.id}`,
      );
    }

    // One audit row per new ledger row: a re-delivery that adds nothing to
    // the ledger is never audited twice.
    for (const row of recorded) {
      if (row.historical) continue;
      await onPaymentEvent?.(
        {
          type: `payment.${row.type}`,
          provider: BillingProvider.MOYASAR,
          referenceId: attempt.referenceId,
          attemptId: attempt.id,
          paymentId: payment.id,
          variantId: attempt.variantId,
          amount: row.amount,
          currency: row.currency,
          refundedTotal: row.refundedTotal,
          periodEffect: row.periodEffect as BillingPaymentEvent["periodEffect"],
          occurredAt: row.occurredAt.toISOString(),
          source,
          ...(row.reason ? { reason: row.reason } : {}),
        },
        tx,
      );
    }
  });
};

/** Whether the subscription or order this attempt paid for still grants. */
const grantIsActive = async (tx: Tx, attempt: SelectPaymentAttempt) => {
  const now = new Date();
  if (attempt.subscriptionId) {
    const [row] = await tx
      .select({ status: subscription.status, end: subscription.periodEndsAt })
      .from(subscription)
      .where(eq(subscription.id, attempt.subscriptionId));
    if (
      row &&
      (row.status === "active" || row.status === "trialing") &&
      row.end > now
    ) {
      return true;
    }
  }
  if (attempt.orderId) {
    const [row] = await tx
      .select({ status: order.status })
      .from(order)
      .where(eq(order.id, attempt.orderId));
    if (row?.status === "succeeded") return true;
  }
  return false;
};

/**
 * Repairs one attempt left by slice 1, which marked refunds and voids final
 * on the attempt but never ended the grant. It re-fetches the paying payment
 * and applies what it says to ONLY this attempt's subscription/order. A full
 * refund or void ends the grant now. A partial refund (which slice 1 also
 * labelled `refunded`) goes back to `partially_refunded` and keeps the
 * period. Idempotent: once the grant is ended or the label corrected, the
 * attempt no longer qualifies. Ledger rows are imported as `backfill` without
 * a new audit (slice 1 audited the refund already). Returns whether it
 * changed anything.
 */
export const repairLegacyGrant = async (attemptId: string) =>
  db.transaction(async (tx) => {
    const attempt = await lockAttempt(tx, attemptId);
    if (
      !attempt?.providerPaymentId ||
      (attempt.status !== "refunded" && attempt.status !== "voided") ||
      !(await grantIsActive(tx, attempt))
    ) {
      return false;
    }
    const payment = await fetchPayment(attempt.providerPaymentId);
    const facts = classifyPayment(payment);
    let decision: Transition;
    if (facts?.kind === "refunded" || facts?.kind === "voided") {
      decision = {
        next: facts.kind,
        effect: "end",
        refundedAmount:
          facts.kind === "refunded" ? facts.refunded : attempt.refundedAmount,
        reason: null,
      };
    } else if (facts?.kind === "captured") {
      decision = {
        next: facts.refunded > 0 ? "partially_refunded" : "paid",
        effect: "none",
        refundedAmount: facts.refunded,
        reason: null,
      };
    } else {
      logger.warn(
        `[moyasar] legacy attempt ${attempt.id}: payment state unusable, left as is`,
      );
      return false;
    }
    await applyTransition(tx, attempt, decision, payment.id);
    await recordLedger(
      tx,
      attempt,
      payment,
      ledgerEventsFor(facts, null),
      decision,
      true,
    );
    logger.info(`[moyasar] legacy attempt ${attempt.id} repaired`);
    return true;
  });
