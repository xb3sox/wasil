import { notFound } from "next/navigation";
import { Suspense } from "react";

import { getOrganization } from "~/lib/auth/server";
import { getMetadata } from "~/lib/metadata";
import { AnalyticsSkeleton } from "~/modules/analytics/components/analytics-skeleton";
import { AnalyticsView } from "~/modules/analytics/components/analytics-view";
import { ANALYTICS_PERIODS, parsePeriod } from "~/modules/overview/lib/format";

export const generateMetadata = getMetadata({
  title: "common:analytics",
  description: "dashboard:analytics.description",
});

export default async function AnalyticsPage({
  params,
  searchParams,
}: {
  params: Promise<{ organization: string }>;
  searchParams: Promise<{
    period?: string | string[];
    agent?: string | string[];
  }>;
}) {
  const [{ organization }, { period: rawPeriod, agent: rawAgent }] =
    await Promise.all([params, searchParams]);
  const activeOrganization = await getOrganization({ slug: organization });
  if (!activeOrganization) return notFound();
  const period = parsePeriod(rawPeriod, ANALYTICS_PERIODS);
  // Issue #105: one agent's numbers; the API checks it is this workspace's.
  const agentId = (Array.isArray(rawAgent) ? rawAgent[0] : rawAgent) || null;

  return (
    <Suspense key={`${period}:${agentId}`} fallback={<AnalyticsSkeleton />}>
      <AnalyticsView
        slug={organization}
        organizationId={activeOrganization.id}
        period={period}
        agentId={agentId}
      />
    </Suspense>
  );
}
