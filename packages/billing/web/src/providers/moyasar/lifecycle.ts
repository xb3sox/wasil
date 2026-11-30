import type { MoyasarPayment } from "./api";
import type { SelectPaymentAttempt } from "@workspace/db/schema";

/**
 * Payment-attempt state machine (one attempt = one hosted invoice = one plan
 * period). Every decision is made from the payment as RE-FETCHED from
 * Moyasar's API (status, amount, refunded), never from a webhook body, so the
 * same payment state always yields the same result whatever order, number or
 * path (webhook or reconciliation) the events arrive by.
 *
 * | from                              | re-fetched payment (P)                | to                 | plan period              |
 * | --------------------------------- | ------------------------------------- | ------------------ | ------------------------ |
 * | pending, failed, rejected, expired| paid, refunded = 0                    | paid               | granted (once)           |
 * | pending, failed, rejected, expired| paid, 0 < refunded < amount           | partially_refunded | granted (once)           |
 * | pending, failed, rejected         | fully refunded (refunded ≥ amount)    | failed (refunded)  | never granted            |
 * | pending, failed, rejected         | voided                                | failed (voided)    | never granted            |
 * | pending, failed, rejected         | failed / expired                      | failed             | none                     |
 * | pending, failed, rejected, expired| amount/currency/invoice/metadata off  | rejected           | none                     |
 * | pending, failed, rejected         | (invoice expired or canceled, job)    | expired            | none                     |
 * | paid, partially_refunded          | same P, refunded grew, < amount       | partially_refunded | stays active             |
 * | paid, partially_refunded          | same P, refunded ≥ amount             | refunded (final)   | ENDS now                 |
 * | paid, partially_refunded          | same P, voided                        | voided (final)     | ENDS now                 |
 * | paid, partially_refunded          | same P, failed / unchanged            | unchanged          | unchanged                |
 * | paid, partially_refunded, final   | another payment on the same invoice   | unchanged          | unchanged (recorded)     |
 * | refunded, voided (grant ended)    | anything                              | unchanged          | unchanged                |
 * | refunded, voided, grant ACTIVE*   | same P: captured / refunded / voided  | as for paid        | as for paid              |
 * | any                               | refunded not a safe int in 0..amount  | unchanged          | unchanged (`rejected`)   |
 *
 * (*) only rows written by slice 1, which marked refunds/voids final without
 * ending the grant; the reconciliation job finds them.
 *
 * A refund or void only touches the period its own payment paid: older
 * periods are other attempts, so refunding last month never ends this month.
 * Each money movement is also written once to the `payment_event` ledger (see
 * `ledgerEventsFor`); the ledger row, not the transition, gates the audit.
 */

export type AttemptStatus = SelectPaymentAttempt["status"];

/** Not paid yet: the invoice can still be paid by its next payment. */
export const UNPAID_STATUSES = [
  "pending",
  "failed",
  "rejected",
  "expired",
] as const satisfies readonly AttemptStatus[];

/** Paid and holding a plan period. */
export const SETTLED_STATUSES = [
  "paid",
  "partially_refunded",
] as const satisfies readonly AttemptStatus[];

const isUnpaid = (status: AttemptStatus) =>
  (UNPAID_STATUSES as readonly AttemptStatus[]).includes(status);
const isSettled = (status: AttemptStatus) =>
  (SETTLED_STATUSES as readonly AttemptStatus[]).includes(status);

/** What Moyasar says happened to the money of one payment. */
export type PaymentFacts =
  /** Captured; `refunded` is the cumulative refund, 0 ≤ refunded < amount. */
  | { kind: "captured"; refunded: number }
  | { kind: "refunded"; refunded: number }
  | { kind: "voided" }
  | { kind: "failed" }
  /** Unusable amounts (refunded outside 0..amount, missing, not an integer). */
  | { kind: "invalid" };

const isAmount = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0;

/**
 * Moyasar payment → facts; null = not a final money movement (initiated,
 * authorized, captured, verified) or unreadable. Hosted invoices are captured
 * automatically, so `paid` is the captured state. Whether a partially refunded
 * payment reports `paid` or `refunded` is not documented, so both are read by
 * the `refunded` amount: below `amount` is a partial refund, equal to it is a
 * full one. A refund is only ever applied from a safe integer in 1..amount
 * (`paid` may also carry 0); a missing, non-integer, negative or above-charge
 * value — or a `refunded` status without a positive total — is `invalid`:
 * recorded as `rejected`, and it changes nothing.
 */
export const classifyPayment = (
  payment: MoyasarPayment,
): PaymentFacts | null => {
  const { amount, refunded } = payment;
  switch (payment.status) {
    case "paid":
    case "refunded":
      if (
        !isAmount(amount) ||
        amount === 0 ||
        !isAmount(refunded) ||
        refunded > amount ||
        (payment.status === "refunded" && refunded === 0)
      ) {
        return { kind: "invalid" };
      }
      return refunded === amount
        ? { kind: "refunded", refunded }
        : { kind: "captured", refunded };
    case "voided":
      return { kind: "voided" };
    case "failed":
    case "expired":
      return { kind: "failed" };
    default:
      return null;
  }
};

export type PeriodEffect = "grant" | "end" | "none";

export interface Transition {
  next: AttemptStatus;
  effect: PeriodEffect;
  refundedAmount: number;
  reason: string | null;
}

/**
 * The attempt's next state for one payment's facts; null = nothing changes.
 * `mismatch` is the server-side check that failed (amount, currency, invoice,
 * metadata), if any. `grantActive` says whether the subscription/order this
 * attempt paid for still grants access: only a final (refunded/voided) row
 * written by slice 1 can be final while its grant is active, and it is then
 * settled by the same rules as a paid one.
 */
export const transition = (
  attempt: Pick<
    SelectPaymentAttempt,
    "status" | "providerPaymentId" | "failureReason" | "refundedAmount"
  >,
  facts: PaymentFacts,
  paymentId: string,
  mismatch: string | null,
  grantActive = false,
): Transition | null => {
  const { status } = attempt;
  if (facts.kind === "invalid") return null;

  if ((status === "refunded" || status === "voided") && grantActive) {
    // Slice 1 labelled the attempt final but never ended its grant.
    if (attempt.providerPaymentId !== paymentId || mismatch) return null;
    switch (facts.kind) {
      case "captured":
        // Slice 1 also labelled partial refunds `refunded`: relabel, keep.
        return {
          next: facts.refunded > 0 ? "partially_refunded" : "paid",
          effect: "none",
          refundedAmount: facts.refunded,
          reason: null,
        };
      case "refunded":
        return {
          next: "refunded",
          effect: "end",
          refundedAmount: facts.refunded,
          reason: null,
        };
      case "voided":
        return {
          next: "voided",
          effect: "end",
          refundedAmount: attempt.refundedAmount,
          reason: null,
        };
      case "failed":
        return null;
    }
  }

  if (isSettled(status)) {
    // Only the payment that paid this period can change it.
    if (attempt.providerPaymentId !== paymentId || mismatch) return null;
    switch (facts.kind) {
      case "captured":
        return facts.refunded > attempt.refundedAmount
          ? {
              next: "partially_refunded",
              effect: "none",
              refundedAmount: facts.refunded,
              reason: null,
            }
          : null;
      case "refunded":
        return {
          next: "refunded",
          effect: "end",
          refundedAmount: facts.refunded,
          reason: null,
        };
      case "voided":
        return {
          next: "voided",
          effect: "end",
          refundedAmount: attempt.refundedAmount,
          reason: null,
        };
      case "failed":
        // A late failure never downgrades a paid period.
        return null;
    }
  }

  if (!isUnpaid(status)) return null; // refunded / voided are final

  let decision: Transition;
  if (mismatch) {
    decision = {
      next: "rejected",
      effect: "none",
      refundedAmount: 0,
      reason: mismatch,
    };
  } else if (facts.kind === "captured") {
    return {
      next: facts.refunded > 0 ? "partially_refunded" : "paid",
      effect: "grant",
      refundedAmount: facts.refunded,
      reason: null,
    };
  } else if (status === "expired") {
    // An expired invoice only ever moves again if a payment captured.
    return null;
  } else {
    decision = {
      next: "failed",
      effect: "none",
      // A payment refunded before we saw it paid: keep its total on record.
      refundedAmount: facts.kind === "refunded" ? facts.refunded : 0,
      reason: facts.kind === "failed" ? null : facts.kind,
    };
  }

  if (
    status === decision.next &&
    attempt.providerPaymentId === paymentId &&
    attempt.failureReason === decision.reason
  ) {
    return null;
  }
  return decision;
};

export type LedgerEventType =
  | "confirmed"
  | "refunded"
  | "voided"
  | "failed"
  | "rejected";

export interface LedgerEvent {
  type: LedgerEventType;
  /** Cumulative refunded amount after the event (0 except for refunds). */
  refundedTotal: number;
  reason: string | null;
}

/**
 * The ledger rows a payment's facts imply, independent of arrival order. A
 * payment seen already refunded still records its capture first, so a credit
 * note always has an original payment to point at. Each refund total is its
 * own row (partial 30, then full 99 = two rows); the ledger's unique key
 * (payment, type, refundedTotal) drops repeats.
 */
export const ledgerEventsFor = (
  facts: PaymentFacts,
  mismatch: string | null,
): LedgerEvent[] => {
  if (facts.kind === "invalid") {
    return [{ type: "rejected", refundedTotal: 0, reason: "refund_amount" }];
  }
  if (mismatch)
    return [{ type: "rejected", refundedTotal: 0, reason: mismatch }];
  switch (facts.kind) {
    case "captured":
      return [
        { type: "confirmed", refundedTotal: 0, reason: null },
        ...(facts.refunded > 0
          ? [
              {
                type: "refunded" as const,
                refundedTotal: facts.refunded,
                reason: null,
              },
            ]
          : []),
      ];
    case "refunded":
      return [
        { type: "confirmed", refundedTotal: 0, reason: null },
        { type: "refunded", refundedTotal: facts.refunded, reason: null },
      ];
    case "voided":
      return [{ type: "voided", refundedTotal: 0, reason: null }];
    case "failed":
      return [{ type: "failed", refundedTotal: 0, reason: null }];
  }
};

/** Expiry, decided by the reconciliation job from the re-fetched invoice. */
export const canExpire = (status: AttemptStatus) =>
  status === "pending" || status === "failed" || status === "rejected";
