import {
  and,
  asc,
  eq,
  gt,
  inArray,
  isNotNull,
  isNull,
  lt,
  lte,
  or,
  sql,
} from "@workspace/db";
import { paymentAttempt } from "@workspace/db/schema";
import { db } from "@workspace/db/server";
import { logger } from "@workspace/shared/logger";

import { BillingProvider } from "../types";
import { fetchInvoice, MoyasarApiError, MoyasarNotFoundError } from "./api";
import { INVOICE_TTL_MS } from "./checkout";
import { canExpire, SETTLED_STATUSES } from "./lifecycle";
import { isAttemptBusy, lockAttempt, processPayment } from "./payment";

import type { PaymentEventCallback } from "../types";
import type { MoyasarInvoice } from "./api";
import type { SelectPaymentAttempt } from "@workspace/db/schema";

/** Defaults; every one can be overridden per call (tests, ops tuning). */
export const RECONCILE_DEFAULTS = {
  /** Rows claimed per pass. */
  batchSize: 25,
  /** A checkout younger than this is left to its webhook. */
  pendingAfterMs: 10 * 60 * 1000,
  /** Unpaid invoices are re-checked this often until they expire. */
  pendingRecheckMs: 15 * 60 * 1000,
  /** Paid attempts are re-checked for missed refunds/voids this often... */
  paidRecheckMs: 12 * 60 * 60 * 1000,
  /** ...but only while paid within this window. */
  paidLookbackMs: 45 * 24 * 60 * 60 * 1000,
  /** A claimed row is invisible to other workers this long (crash safety). */
  leaseMs: 5 * 60 * 1000,
  /** Backoff after a provider error: base * 2^failures, capped. */
  backoffBaseMs: 5 * 60 * 1000,
  backoffMaxMs: 6 * 60 * 60 * 1000,
  /** Retry soon when a webhook holds the attempt right now. */
  busyRetryMs: 60 * 1000,
  /** Invoice payments looked at per pass (Moyasar retries are few). */
  maxPaymentsPerInvoice: 10,
  /** After `expired_at`, wait this long before expiring locally. */
  expiryGraceMs: 30 * 60 * 1000,
};

export interface ReconcileOptions extends Partial<typeof RECONCILE_DEFAULTS> {
  /** Restrict to these tenants (tests on a shared database). */
  referenceIds?: string[];
  onPaymentEvent?: PaymentEventCallback;
  now?: () => Date;
}

export interface ReconcileResult {
  claimed: number;
  /** Rows whose state was re-checked without a provider error. */
  checked: number;
  expired: number;
  busy: number;
  errors: number;
  /** Moyasar answered 429: the pass stopped early; the caller should wait. */
  rateLimited: boolean;
}

const PAYMENT_STATES_WORTH_FETCHING = new Set([
  "paid",
  "failed",
  "refunded",
  "voided",
  "expired",
]);

const UNPAID_RECHECK = ["pending", "failed", "rejected"] as const;

/**
 * Claims due rows with `FOR UPDATE SKIP LOCKED` and leases them by moving
 * `next_reconcile_at` forward in the same statement: a second worker either
 * skips the locked rows or, once committed, sees them as not due. A crashed
 * worker's lease simply runs out.
 */
const claimDue = async (
  now: Date,
  opts: typeof RECONCILE_DEFAULTS,
  referenceIds?: string[],
) => {
  const due = and(
    eq(paymentAttempt.provider, BillingProvider.MOYASAR),
    isNotNull(paymentAttempt.providerInvoiceId),
    or(
      isNull(paymentAttempt.nextReconcileAt),
      lte(paymentAttempt.nextReconcileAt, now),
    ),
    or(
      and(
        inArray(paymentAttempt.status, [...UNPAID_RECHECK]),
        lt(
          paymentAttempt.createdAt,
          new Date(now.getTime() - opts.pendingAfterMs),
        ),
      ),
      and(
        inArray(paymentAttempt.status, [...SETTLED_STATUSES]),
        isNotNull(paymentAttempt.providerPaymentId),
        gt(
          paymentAttempt.paidAt,
          new Date(now.getTime() - opts.paidLookbackMs),
        ),
      ),
    ),
    referenceIds
      ? inArray(paymentAttempt.referenceId, referenceIds)
      : undefined,
  );

  const candidates = db
    .select({ id: paymentAttempt.id })
    .from(paymentAttempt)
    .where(due)
    .orderBy(
      sql`${paymentAttempt.nextReconcileAt} asc nulls first`,
      asc(paymentAttempt.createdAt),
    )
    .limit(opts.batchSize)
    .for("update", { skipLocked: true });

  return db
    .update(paymentAttempt)
    .set({ nextReconcileAt: new Date(now.getTime() + opts.leaseMs) })
    .where(inArray(paymentAttempt.id, candidates))
    .returning();
};

const schedule = (id: string, at: Date, failures: number) =>
  db
    .update(paymentAttempt)
    .set({ nextReconcileAt: at, reconcileFailures: failures })
    .where(eq(paymentAttempt.id, id));

/** Moyasar's word first; our own deadline (+ grace) if it never flips. */
const invoiceHasExpired = (
  invoice: MoyasarInvoice,
  attempt: SelectPaymentAttempt,
  now: Date,
  graceMs: number,
) => {
  if (invoice.status === "expired" || invoice.status === "canceled") {
    return true;
  }
  if (invoice.status !== "initiated" && invoice.status !== "failed") {
    return false;
  }
  const stated = invoice.expired_at ? new Date(invoice.expired_at) : null;
  const deadline =
    stated && !Number.isNaN(stated.getTime())
      ? stated.getTime()
      : attempt.createdAt.getTime() + INVOICE_TTL_MS;
  return now.getTime() > deadline + graceMs;
};

/**
 * Marks an unpaid attempt expired, under its row lock and against the invoice
 * re-fetched under that lock. A payment that captures later still pays it
 * (expired → paid is allowed), so this never strands money.
 */
const expireAttempt = async (
  attemptId: string,
  now: Date,
  opts: typeof RECONCILE_DEFAULTS,
  onPaymentEvent?: PaymentEventCallback,
) =>
  db.transaction(async (tx) => {
    const attempt = await lockAttempt(tx, attemptId);
    if (!attempt?.providerInvoiceId || !canExpire(attempt.status)) {
      return false;
    }
    const invoice = await fetchInvoice(attempt.providerInvoiceId);
    if (!invoiceHasExpired(invoice, attempt, now, opts.expiryGraceMs)) {
      return false;
    }
    if (
      (invoice.payments ?? []).some(
        (p) => p.status === "paid" || p.status === "refunded",
      )
    ) {
      // Money moved on it: settlement through processPayment decides.
      return false;
    }
    const reason = invoice.status === "canceled" ? "canceled" : "expired";
    await tx
      .update(paymentAttempt)
      .set({ status: "expired", failureReason: reason })
      .where(eq(paymentAttempt.id, attempt.id));
    await onPaymentEvent?.(
      {
        type: "payment.expired",
        provider: BillingProvider.MOYASAR,
        referenceId: attempt.referenceId,
        attemptId: attempt.id,
        paymentId: null,
        variantId: attempt.variantId,
        amount: attempt.amount,
        currency: attempt.currency,
        periodEffect: "none",
        occurredAt: now.toISOString(),
        source: "reconcile",
        reason,
      },
      tx,
    );
    logger.info(`[moyasar] attempt ${attempt.id} -> expired`);
    return true;
  });

/**
 * One row: settle every payment of an unpaid invoice (a missed
 * `payment_paid` activates through the same `processPayment` the webhook
 * uses), expire it once Moyasar says so, or re-check the paying payment of a
 * paid period for a missed refund/void. Returns whether it expired.
 */
const reconcileAttempt = async (
  attempt: SelectPaymentAttempt,
  now: Date,
  opts: typeof RECONCILE_DEFAULTS,
  onPaymentEvent?: PaymentEventCallback,
) => {
  const settle = { onPaymentEvent, source: "reconcile" as const };

  if (
    (SETTLED_STATUSES as readonly string[]).includes(attempt.status) &&
    attempt.providerPaymentId
  ) {
    await processPayment(attempt.providerPaymentId, settle);
    return false;
  }

  const invoice = await fetchInvoice(attempt.providerInvoiceId!);
  const payments = (invoice.payments ?? [])
    .filter(
      (p) =>
        typeof p?.id === "string" &&
        PAYMENT_STATES_WORTH_FETCHING.has(p.status),
    )
    // Captured payments first: a grant never waits behind failed retries.
    .sort(
      (a, b) =>
        Number(b.status === "paid" || b.status === "refunded") -
        Number(a.status === "paid" || a.status === "refunded"),
    )
    .slice(0, opts.maxPaymentsPerInvoice);
  for (const payment of payments) {
    await processPayment(payment.id, settle);
  }

  if (invoiceHasExpired(invoice, attempt, now, opts.expiryGraceMs)) {
    return expireAttempt(attempt.id, now, opts, onPaymentEvent);
  }
  return false;
};

const errorLabel = (error: unknown) =>
  error instanceof MoyasarApiError
    ? `moyasar ${error.upstreamStatus}`
    : error instanceof Error
      ? error.name
      : "error";

/**
 * One reconciliation pass over Moyasar payment attempts. Safe to run from
 * several workers at once (rows are claimed with SKIP LOCKED and leased) and
 * alongside webhooks (each settlement takes the attempt's row lock NOWAIT; a
 * busy row is retried shortly). Logs counts and ids only.
 */
export const reconcileMoyasarPayments = async (
  options: ReconcileOptions = {},
): Promise<ReconcileResult> => {
  const { referenceIds, onPaymentEvent, now: clock, ...overrides } = options;
  const opts = { ...RECONCILE_DEFAULTS, ...overrides };
  const now = clock?.() ?? new Date();
  const result: ReconcileResult = {
    claimed: 0,
    checked: 0,
    expired: 0,
    busy: 0,
    errors: 0,
    rateLimited: false,
  };

  const claimed = await claimDue(now, opts, referenceIds);
  result.claimed = claimed.length;

  for (const attempt of claimed) {
    if (result.rateLimited) {
      // Leave the rest leased; they come back after the backoff.
      await schedule(
        attempt.id,
        new Date(now.getTime() + opts.backoffBaseMs),
        attempt.reconcileFailures,
      );
      continue;
    }
    try {
      if (await reconcileAttempt(attempt, now, opts, onPaymentEvent)) {
        result.expired += 1;
      }
      result.checked += 1;
      const settled = (SETTLED_STATUSES as readonly string[]).includes(
        attempt.status,
      );
      await schedule(
        attempt.id,
        new Date(
          now.getTime() +
            (settled ? opts.paidRecheckMs : opts.pendingRecheckMs),
        ),
        0,
      );
    } catch (error) {
      if (isAttemptBusy(error)) {
        result.busy += 1;
        await schedule(
          attempt.id,
          new Date(now.getTime() + opts.busyRetryMs),
          attempt.reconcileFailures,
        );
        continue;
      }
      if (error instanceof MoyasarApiError && error.upstreamStatus === 429) {
        result.rateLimited = true;
      }
      if (error instanceof MoyasarNotFoundError) {
        // The invoice is gone at Moyasar: nothing to settle; check rarely.
        logger.warn(`[moyasar] reconcile ${attempt.id}: invoice not found`);
      }
      result.errors += 1;
      const failures = attempt.reconcileFailures + 1;
      const delay = Math.min(
        opts.backoffBaseMs * 2 ** Math.min(failures - 1, 16),
        opts.backoffMaxMs,
      );
      logger.warn(
        `[moyasar] reconcile ${attempt.id} failed (${errorLabel(error)}); retry in ${Math.round(delay / 1000)}s`,
      );
      await schedule(attempt.id, new Date(now.getTime() + delay), failures);
    }
  }

  return result;
};
