import { and, eq, inArray, isNotNull } from "@workspace/db";
import { paymentAttempt } from "@workspace/db/schema";
import { db } from "@workspace/db/server";
import { HttpStatusCode } from "@workspace/shared/constants";
import { logger } from "@workspace/shared/logger";
import { HttpException } from "@workspace/shared/utils";

import { BillingProvider } from "../types";
import { canExpire, UNPAID_STATUSES } from "./lifecycle";
import { lockAttempt } from "./payment";
import { closeInvoice } from "./renewal";

import type { BillingProviderStrategy } from "../types";

/**
 * Moyasar has no subscriptions (issue #585): the renewal pass skips a period
 * whose store canceled (the `subscription_cancellation` row the API writes),
 * and renews a downgraded one at the cheaper variant. Cancelling also closes
 * a renewal invoice already issued, so it can no longer be paid. There is no
 * pause.
 */
export const cancelSubscription: BillingProviderStrategy["cancelSubscription"] =
  async ({ subscriptionId }) => {
    const open = await db
      .select({
        id: paymentAttempt.id,
        invoiceId: paymentAttempt.providerInvoiceId,
      })
      .from(paymentAttempt)
      .where(
        and(
          eq(paymentAttempt.provider, BillingProvider.MOYASAR),
          eq(paymentAttempt.renewsSubscriptionId, subscriptionId),
          inArray(paymentAttempt.status, ["pending", "failed", "rejected"]),
          isNotNull(paymentAttempt.providerInvoiceId),
        ),
      );

    for (const renewal of open) {
      let paid: Awaited<ReturnType<typeof closeInvoice>>;
      try {
        paid = await closeInvoice(renewal.invoiceId!);
      } catch (error) {
        logger.error(
          `[moyasar] cancel: renewal invoice ${renewal.id} not closed: ${String(error)}`,
        );
        throw new HttpException(HttpStatusCode.BAD_GATEWAY, {
          code: "billing:error.subscriptionUpdate",
        });
      }
      // Paid before the cancel: the next period is the store's.
      if (paid) {
        throw new HttpException(HttpStatusCode.CONFLICT, {
          code: "billing:error.renewalPaid",
        });
      }
      await db.transaction(async (tx) => {
        const attempt = await lockAttempt(tx, renewal.id);
        if (
          !attempt ||
          !(UNPAID_STATUSES as readonly string[]).includes(attempt.status) ||
          !canExpire(attempt)
        ) {
          return;
        }
        await tx
          .update(paymentAttempt)
          .set({
            status: "expired",
            failureReason: "canceled",
            expiredAt: new Date(),
          })
          .where(eq(paymentAttempt.id, attempt.id));
      });
    }
    return { url: null };
  };

/** A period renews at another variant only until its invoice is issued. */
export const canChangeRenewal: BillingProviderStrategy["canChangeRenewal"] =
  async (subscriptionId) => {
    const [issued] = await db
      .select({ id: paymentAttempt.id })
      .from(paymentAttempt)
      .where(eq(paymentAttempt.renewsSubscriptionId, subscriptionId))
      .limit(1);
    return !issued;
  };
