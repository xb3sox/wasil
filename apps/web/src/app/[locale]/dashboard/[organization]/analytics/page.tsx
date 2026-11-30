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
  searchParams: Promise<{ period?: string | string[] }>;
}) {
  const [{ organization }, { period: rawPeriod }] = await Promise.all([
    params,
    searchParams,
  ]);
  const activeOrganization = await getOrganization({ slug: organization });
  if (!activeOrganization) return notFound();
  const period = parsePeriod(rawPeriod, ANALYTICS_PERIODS);

  return (
    <Suspense key={period} fallback={<AnalyticsSkeleton />}>
      <AnalyticsView
        slug={organization}
        organizationId={activeOrganization.id}
        period={period}
      />
    </Suspense>
  );
}
