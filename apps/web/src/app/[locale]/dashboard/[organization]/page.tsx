import { notFound } from "next/navigation";
import { Suspense } from "react";

import { getOrganization } from "~/lib/auth/server";
import { getMetadata } from "~/lib/metadata";
import { HomeSkeleton } from "~/modules/overview/components/home-skeleton";
import { HomeView } from "~/modules/overview/components/home-view";
import { parsePeriod } from "~/modules/overview/lib/format";

export const generateMetadata = getMetadata({
  title: "common:home",
  description: "dashboard:organization.home.description",
});

export default async function OrganizationPage({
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
  const period = parsePeriod(rawPeriod);

  return (
    <Suspense key={period} fallback={<HomeSkeleton />}>
      <HomeView
        slug={organization}
        organizationId={activeOrganization.id}
        period={period}
      />
    </Suspense>
  );
}
