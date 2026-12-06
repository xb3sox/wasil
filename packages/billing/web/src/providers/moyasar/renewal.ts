import {
  aliasedTable,
  and,
  asc,
  eq,
  exists,
  gt,
  inArray,
  isNotNull,
  isNull,
  lt,
  lte,
  notExists,
  notInArray,
  sql,
} from "@workspace/db";
import { customer, paymentAttempt, subscription } from "@workspace/db/schema";
import { db } from "@workspace/db/server";
import { logger } from "@workspace/shared/logger";

import { BillingProvider } from "../types";
import { createInvoice } from "./api";
import { MOYASAR_CURRENCY, resolvePrice } from "./checkout";
import { SETTLED_STATUSES, UNPAID_STATUSES } from "./lifecycle";

/** Defaults; every one can be overridden per call (tests, ops tuning). */
export const RENEWAL_DEFAULTS = {
  /** The next period's invoice is issued this long before the current ends. */
  leadMs: 3 * 24 * 60 * 60 * 1000,
  /**
   * The renewal invoice stays payable this long after the period ends; a
   * period that ended without one (worker down, invoice error) is still
   * invoiced within this window.
   */
  graceMs: 3 * 24 * 60 * 60 * 1000,
  /** Due periods read per query; a pass reads until none are left. */
  batchSize: 25,
  /** A renewal row still without an invoice after this long was abandoned. */
  staleMs: 60 * 60 * 1000,
};

/**
 * The renewal is priced from the catalog when its invoice is issued; this
 * is a period whose price differs from what its current period was paid.
 */
export interface RenewalPriceChange {
  referenceId: string;
  variantId: string;
  /** Minor units paid for the period ending now. */
  previousAmount: number;
  /** Minor units of the renewal invoice. */
  amount: number;
  currency: string;
  /** When the renewed period (and so the old price) ends. */
  periodEndsAt: Date;
  /** The hosted renewal invoice, payable at the new price. */
  invoiceUrl: string;
}

export interface RenewalOptions extends Partial<typeof RENEWAL_DEFAULTS> {
  /**
   * Where the hosted invoice sends the payer back (success and back): one
   * URL, or one per tenant (its billing page).
   */
  returnUrl: string | ((referenceId: string) => Promise<string> | string);
  /**
   * Called once per renewal invoice issued at a different price than the
   * period it renews, before that invoice can be paid (so the customer is
   * told before the new price applies). A failure is logged; the invoice
   * stays issued.
   */
  onPriceChange?: (notice: RenewalPriceChange) => Promise<void>;
  /** Restrict to these tenants (tests on a shared database). */
  referenceIds?: string[];
  now?: () => Date;
}

export interface RenewalResult {
  /** Renewal invoices issued this pass. */
  invoiced: number;
  /** Ended periods whose renewal invoice is unpaid, moved to `past_due`. */
  pastDue: number;
  /** Periods whose variant can no longer be bought through Moyasar. */
  skipped: number;
  errors: number;
}

const later = aliasedTable(subscription, "later_subscription");
const renewal = aliasedTable(paymentAttempt, "renewal_attempt");

/** A later-ending Moyasar period of the same customer supersedes this one. */
const superseded = () =>
  exists(
    db
      .select({ one: sql`1` })
      .from(later)
      .where(
        and(
          eq(later.customerId, subscription.customerId),
          eq(later.store, BillingProvider.MOYASAR),
          inArray(later.status, ["active", "trialing", "past_due"]),
          gt(later.periodEndsAt, subscription.periodEndsAt),
        ),
      ),
  );

const tenantFilter = (referenceIds?: string[]) =>
  referenceIds ? inArray(customer.referenceId, referenceIds) : undefined;

/**
 * Moyasar has no subscriptions, so a renewal is the next period's hosted
 * invoice, issued `leadMs` before the paid period ends, or late (up to
 * `graceMs` after it ended) when no pass issued it in time (one per period:
 * the unique `renews_subscription_id` makes a second pass or worker a
 * no-op). Its hosted URL is stored on the attempt; the billing page shows
 * it as "Pay renewal" (Moyasar does not send API-created invoices).
 * No card is stored or charged: the customer pays it like a checkout, and
 * the same webhook / reconciliation path grants the next period, starting
 * where the current one ends (see `activate` in `payment.ts`).
 *
 * A period that ends while its renewal invoice is unpaid moves to
 * `past_due` (no longer active, so free limits apply); paying the invoice
 * later still grants a period, from the payment time.
 */
export const renewMoyasarSubscriptions = async (
  options: RenewalOptions,
): Promise<RenewalResult> => {
  const {
    returnUrl,
    onPriceChange,
    referenceIds,
    now: clock,
    ...overrides
  } = options;
  const opts = { ...RENEWAL_DEFAULTS, ...overrides };
  const now = clock?.() ?? new Date();
  const result: RenewalResult = {
    invoiced: 0,
    pastDue: 0,
    skipped: 0,
    errors: 0,
  };

  // A pass that died between writing a renewal row and binding its invoice
  // left a row no payment can reach (no invoice id); drop it so the period
  // is renewed again.
  await db
    .delete(paymentAttempt)
    .where(
      and(
        eq(paymentAttempt.provider, BillingProvider.MOYASAR),
        isNotNull(paymentAttempt.renewsSubscriptionId),
        isNull(paymentAttempt.providerInvoiceId),
        eq(paymentAttempt.status, "pending"),
        lt(paymentAttempt.createdAt, new Date(now.getTime() - opts.staleMs)),
        referenceIds
          ? inArray(paymentAttempt.referenceId, referenceIds)
          : undefined,
      ),
    );

  const renewPeriod = async (period: {
    subscriptionId: string;
    periodEndsAt: Date;
    referenceId: string;
    variantId: string;
    paidAmount: number;
  }) => {
    let price: ReturnType<typeof resolvePrice>;
    try {
      price = resolvePrice(period.variantId);
    } catch {
      // Not sold through Moyasar any more (or not in SAR): it simply ends.
      logger.warn(
        `[moyasar] renewal of ${period.subscriptionId}: variant not purchasable, skipped`,
      );
      result.skipped += 1;
      return;
    }
    if (!price.interval) {
      result.skipped += 1;
      return;
    }

    const [attempt] = await db
      .insert(paymentAttempt)
      .values({
        provider: BillingProvider.MOYASAR,
        referenceId: period.referenceId,
        variantId: price.variantId,
        amount: price.amount,
        currency: MOYASAR_CURRENCY,
        interval: price.interval,
        renewsSubscriptionId: period.subscriptionId,
      })
      .onConflictDoNothing()
      .returning();
    // Another worker issued it first.
    if (!attempt) return;

    let invoiceUrl: string;
    try {
      const backUrl =
        typeof returnUrl === "string"
          ? returnUrl
          : await returnUrl(attempt.referenceId);
      const invoice = await createInvoice({
        amount: attempt.amount,
        currency: attempt.currency,
        description: `Wasil ${attempt.variantId} renewal`,
        success_url: backUrl,
        back_url: backUrl,
        // Payable through the grace after the period end (or after now,
        // for a late invoice).
        expired_at: new Date(
          Math.max(period.periodEndsAt.getTime(), now.getTime()) + opts.graceMs,
        ).toISOString(),
        metadata: {
          attemptId: attempt.id,
          referenceId: attempt.referenceId,
          variantId: attempt.variantId,
        },
      });
      if (
        !invoice.url ||
        invoice.amount !== attempt.amount ||
        invoice.currency?.toUpperCase() !== attempt.currency
      ) {
        throw new Error("invoice does not match the requested renewal");
      }
      await db
        .update(paymentAttempt)
        .set({
          providerInvoiceId: invoice.id,
          providerInvoiceUrl: invoice.url,
        })
        .where(eq(paymentAttempt.id, attempt.id));
      logger.info(
        `[moyasar] renewal ${attempt.id} issued for ${period.subscriptionId}`,
      );
      result.invoiced += 1;
      invoiceUrl = invoice.url;
    } catch (error) {
      // No invoice is bound to it, so no payment can reach it: drop the row
      // so the next pass issues the renewal again.
      await db.delete(paymentAttempt).where(eq(paymentAttempt.id, attempt.id));
      logger.error(
        `[moyasar] renewal of ${period.subscriptionId} failed: ${String(error)}`,
      );
      result.errors += 1;
      return;
    }

    if (!onPriceChange || attempt.amount === period.paidAmount) return;
    try {
      await onPriceChange({
        referenceId: attempt.referenceId,
        variantId: attempt.variantId,
        previousAmount: period.paidAmount,
        amount: attempt.amount,
        currency: attempt.currency,
        periodEndsAt: period.periodEndsAt,
        invoiceUrl,
      });
    } catch (error) {
      logger.error(
        `[moyasar] price change notice for renewal ${attempt.id} failed: ${String(error)}`,
      );
    }
  };

  // Periods handled this pass (skipped or failed) are not read again.
  const seen: string[] = [];
  const dueBatch = () =>
    db
      .select({
        subscriptionId: subscription.id,
        periodEndsAt: subscription.periodEndsAt,
        referenceId: paymentAttempt.referenceId,
        variantId: subscription.variantId,
        paidAmount: paymentAttempt.amount,
      })
      .from(subscription)
      .innerJoin(customer, eq(customer.id, subscription.customerId))
      // The attempt that paid this period.
      .innerJoin(
        paymentAttempt,
        eq(paymentAttempt.subscriptionId, subscription.id),
      )
      .where(
        and(
          eq(subscription.store, BillingProvider.MOYASAR),
          eq(subscription.status, "active"),
          // Ending within the lead, or ended within the grace without one.
          gt(subscription.periodEndsAt, new Date(now.getTime() - opts.graceMs)),
          lte(subscription.periodEndsAt, new Date(now.getTime() + opts.leadMs)),
          inArray(paymentAttempt.status, [...SETTLED_STATUSES]),
          isNotNull(paymentAttempt.interval),
          notExists(
            db
              .select({ one: sql`1` })
              .from(renewal)
              .where(eq(renewal.renewsSubscriptionId, subscription.id)),
          ),
          sql`not ${superseded()}`,
          seen.length ? notInArray(subscription.id, seen) : undefined,
          tenantFilter(referenceIds),
        ),
      )
      .orderBy(asc(subscription.periodEndsAt))
      .limit(opts.batchSize);

  for (let due = await dueBatch(); due.length; due = await dueBatch()) {
    for (const period of due) {
      seen.push(period.subscriptionId);
      await renewPeriod(period);
    }
  }

  // Ended periods whose renewal invoice is still unpaid.
  const lapsed = await db
    .update(subscription)
    .set({ status: "past_due" })
    .where(
      and(
        eq(subscription.store, BillingProvider.MOYASAR),
        eq(subscription.status, "active"),
        lte(subscription.periodEndsAt, now),
        sql`not ${superseded()}`,
        exists(
          db
            .select({ one: sql`1` })
            .from(renewal)
            .where(
              and(
                eq(renewal.renewsSubscriptionId, subscription.id),
                inArray(renewal.status, [...UNPAID_STATUSES]),
              ),
            ),
        ),
        referenceIds
          ? exists(
              db
                .select({ one: sql`1` })
                .from(customer)
                .where(
                  and(
                    eq(customer.id, subscription.customerId),
                    inArray(customer.referenceId, referenceIds),
                  ),
                ),
            )
          : undefined,
      ),
    )
    .returning({ id: subscription.id });
  result.pastDue = lapsed.length;
  if (lapsed.length) {
    logger.info(`[moyasar] ${lapsed.length} period(s) moved to past_due`);
  }
  return result;
};
