import { CancelReason } from "@workspace/billing";
import { and, count, desc, eq, gte, ne, or, sql } from "@workspace/db";
import {
  organization,
  subscription,
  subscriptionCancellation,
} from "@workspace/db/schema";
import { db } from "@workspace/db/server";

/**
 * A portal cancel counts once the provider reports the period canceled;
 * until then it stays `portal_pending` (the payer may never finish it).
 */
const effectiveOutcome = sql<
  "canceled" | "downgraded" | "portal_pending"
>`case when ${subscriptionCancellation.outcome} = 'portal_pending' and ${subscription.status} = 'canceled' then 'canceled' else ${subscriptionCancellation.outcome}::text end`;

/** Answers the admin list shows, newest first. */
export const CANCELLATIONS_LIST_LIMIT = 500;

/**
 * Every cancel flow answer (issue #585), newest first, with the workspace
 * name (null for a personal workspace). `details` is the store's own text
 * for `other`; no personal data beyond it.
 */
export const listCancellations = async () => {
  const rows = await db
    .select({
      id: subscriptionCancellation.id,
      workspaceId: subscriptionCancellation.workspaceId,
      workspaceName: organization.name,
      workspaceSlug: organization.slug,
      subscriptionId: subscriptionCancellation.subscriptionId,
      variantId: subscriptionCancellation.variantId,
      reason: subscriptionCancellation.reason,
      details: subscriptionCancellation.details,
      outcome: effectiveOutcome,
      downgradeVariantId: subscriptionCancellation.downgradeVariantId,
      periodEndsAt: subscriptionCancellation.periodEndsAt,
      createdAt: subscriptionCancellation.createdAt,
      winBackResult: subscriptionCancellation.winBackResult,
    })
    .from(subscriptionCancellation)
    .innerJoin(
      subscription,
      eq(subscription.id, subscriptionCancellation.subscriptionId),
    )
    .leftJoin(
      organization,
      eq(organization.id, subscriptionCancellation.workspaceId),
    )
    .orderBy(desc(subscriptionCancellation.createdAt))
    .limit(CANCELLATIONS_LIST_LIMIT);
  return { rows };
};

/**
 * The KPI dashboard's cancel reasons (#352, #585): answers in the last
 * `days` days per reason (every reason present, zero included), and how
 * many took the downgrade instead. A portal cancel counts once the period
 * is canceled at the provider.
 */
export const countCancellations = async (days: number) => {
  const since = sql`now() - make_interval(days => ${days})`;
  const rows = await db
    .select({
      reason: subscriptionCancellation.reason,
      outcome: subscriptionCancellation.outcome,
      n: count(),
    })
    .from(subscriptionCancellation)
    .innerJoin(
      subscription,
      eq(subscription.id, subscriptionCancellation.subscriptionId),
    )
    .where(
      and(
        gte(subscriptionCancellation.createdAt, since),
        or(
          ne(subscriptionCancellation.outcome, "portal_pending"),
          eq(subscription.status, "canceled"),
        ),
      ),
    )
    .groupBy(subscriptionCancellation.reason, subscriptionCancellation.outcome);

  const byReason = Object.fromEntries(
    Object.values(CancelReason).map((reason) => [reason, 0]),
  ) as Record<CancelReason, number>;
  let total = 0;
  let downgraded = 0;
  for (const row of rows) {
    byReason[row.reason] += row.n;
    total += row.n;
    if (row.outcome === "downgraded") downgraded += row.n;
  }
  return { total, downgraded, byReason };
};
