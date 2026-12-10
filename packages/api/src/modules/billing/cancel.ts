/**
 * The cancel flow (issue #585): one exit-survey reason, a downgrade offer for
 * a store leaving over price (no provider here has pause logic, so no pause),
 * then the provider stops the renewal. The answer is stored per period, so
 * the win-back email and the admin KPI read it.
 */
import { findDowngradeVariant, isSubscriptionActive } from "@workspace/billing";
import * as web from "@workspace/billing-web/server";
import { and, eq } from "@workspace/db";
import {
  customer,
  subscription,
  subscriptionCancellation,
} from "@workspace/db/schema";
import { db } from "@workspace/db/server";
import { config as i18nConfig } from "@workspace/i18n";
import { HttpStatusCode } from "@workspace/shared/constants";
import { HttpException } from "@workspace/shared/utils";

import { recordBillingAudit } from "./audit";

import type {
  CancelSubscriptionPayload,
  GetCancelOptionsPayload,
} from "@workspace/billing-web/schema";
import type { BillingUser } from "@workspace/billing-web/server";
import type { SelectSubscriptionCancellation } from "@workspace/db/schema";

interface AuditMeta {
  ipAddress?: string | null;
  userAgent?: string | null;
}

/** The workspace's period, or 404 (another tenant's id reads the same). */
const findPeriod = async ({
  referenceId,
  subscriptionId,
}: GetCancelOptionsPayload) => {
  const [row] = await db
    .select({ sub: subscription })
    .from(subscription)
    .innerJoin(customer, eq(customer.id, subscription.customerId))
    .where(
      and(
        eq(subscription.id, subscriptionId),
        eq(customer.referenceId, referenceId),
      ),
    )
    .limit(1);
  if (!row) {
    throw new HttpException(HttpStatusCode.NOT_FOUND, {
      code: "billing:error.subscriptionNotFound",
    });
  }
  return row.sub;
};

const findCancellation = async (subscriptionId: string) =>
  (
    await db
      .select()
      .from(subscriptionCancellation)
      .where(eq(subscriptionCancellation.subscriptionId, subscriptionId))
      .limit(1)
  )[0] ?? null;

/** The downgrade the period can still take, or null. */
const downgradeOffer = async (period: { id: string; variantId: string }) => {
  if (!web.retention.downgrade) return null;
  const target = findDowngradeVariant(period.variantId);
  if (!target || !(await web.canChangeRenewal(period.id))) return null;
  const { variant } = target;
  return {
    variantId: variant.id,
    planId: target.plan.id,
    amount: target.cost,
    currency: ("currency" in variant ? variant.currency : "sar").toUpperCase(),
    interval: "interval" in variant ? variant.interval : null,
  };
};

/** What the cancel dialog shows for one period. */
export const getCancelOptions = async (input: GetCancelOptionsPayload) => {
  const period = await findPeriod(input);
  const cancellation = await findCancellation(period.id);
  return {
    subscriptionId: period.id,
    periodEndsAt: period.periodEndsAt.toISOString(),
    cancellation: cancellation
      ? {
          outcome: cancellation.outcome,
          reason: cancellation.reason,
          downgradeVariantId: cancellation.downgradeVariantId,
        }
      : null,
    offers: {
      pause: web.retention.pause,
      downgrade:
        cancellation?.outcome === "canceled"
          ? null
          : await downgradeOffer(period),
    },
  };
};

const resolveLocale = (locale: string) =>
  (i18nConfig.locales as readonly string[]).includes(locale)
    ? locale
    : i18nConfig.defaultLocale;

/** Puts the survey row back as it was (the provider call failed). */
const restore = async (
  subscriptionId: string,
  previous: SelectSubscriptionCancellation | null,
) => {
  if (!previous) {
    await db
      .delete(subscriptionCancellation)
      .where(eq(subscriptionCancellation.subscriptionId, subscriptionId));
    return;
  }
  const { id: _id, ...values } = previous;
  await db
    .update(subscriptionCancellation)
    .set(values)
    .where(eq(subscriptionCancellation.subscriptionId, subscriptionId));
};

/**
 * Records the reason and either stops the renewal (`canceled`) or, for a
 * price reason that accepts the offer, renews at the cheaper plan
 * (`downgraded`). A downgraded period can still be canceled; a canceled one
 * is final (409).
 */
export const cancelSubscription = async (
  input: CancelSubscriptionPayload,
  user: BillingUser,
  meta: AuditMeta,
) => {
  const period = await findPeriod(input);
  if (!isSubscriptionActive(period)) {
    throw new HttpException(HttpStatusCode.CONFLICT, {
      code: "billing:error.subscriptionNotActive",
    });
  }
  const previous = await findCancellation(period.id);
  if (previous?.outcome === "canceled") {
    throw new HttpException(HttpStatusCode.CONFLICT, {
      code: "billing:error.alreadyCanceled",
    });
  }

  const isDowngrade = input.accept === "downgrade";
  if (isDowngrade && input.reason !== "price") {
    throw new HttpException(HttpStatusCode.BAD_REQUEST, {
      code: "billing:error.downgradeNeedsPriceReason",
    });
  }
  const offer = isDowngrade ? await downgradeOffer(period) : null;
  if (isDowngrade && !offer) {
    throw new HttpException(HttpStatusCode.CONFLICT, {
      code: "billing:error.downgradeUnavailable",
    });
  }

  const values = {
    workspaceId: input.referenceId,
    subscriptionId: period.id,
    variantId: period.variantId,
    reason: input.reason,
    details: input.details ?? null,
    outcome: isDowngrade ? ("downgraded" as const) : ("canceled" as const),
    downgradeVariantId: offer?.variantId ?? null,
    locale: resolveLocale(input.locale),
    periodEndsAt: period.periodEndsAt,
    createdAt: new Date(),
  };
  // Written before the provider call, so the renewal pass already skips (or
  // reprices) the period while the provider closes what is open.
  await db.insert(subscriptionCancellation).values(values).onConflictDoUpdate({
    target: subscriptionCancellation.subscriptionId,
    set: values,
  });

  let url: string | null = null;
  if (!isDowngrade) {
    try {
      ({ url } = await web.cancelSubscription({
        subscriptionId: period.id,
        externalId: period.externalId,
        referenceId: input.referenceId,
        user,
        redirectUrl: input.redirectUrl,
      }));
    } catch (error) {
      await restore(period.id, previous);
      throw error;
    }
  }

  await recordBillingAudit({
    referenceId: input.referenceId,
    actorId: user.id,
    ...meta,
    action: isDowngrade
      ? "billing.subscription.downgraded"
      : "billing.subscription.canceled",
    resourceType: "subscription",
    resourceId: period.id,
    diff: {
      provider: web.provider,
      reason: input.reason,
      variantId: period.variantId,
      ...(offer ? { downgradeVariantId: offer.variantId } : {}),
    },
  });

  return {
    outcome: values.outcome,
    url,
    periodEndsAt: period.periodEndsAt.toISOString(),
  };
};
