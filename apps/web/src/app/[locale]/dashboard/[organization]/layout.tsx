import { dehydrate, HydrationBoundary } from "@tanstack/react-query";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { getBillingSummaryResponseSchema } from "@workspace/api/schema";
import { handle } from "@workspace/api/utils";
import { SidebarInset, SidebarProvider } from "@workspace/ui-web/sidebar";
import { Skeleton } from "@workspace/ui-web/skeleton";

import { pathsConfig } from "~/config/paths";
import { api } from "~/lib/api/server";
import {
  getMemberByUserId,
  getOrganization,
  getSession,
} from "~/lib/auth/server";
import { getQueryClient } from "~/lib/query/server";
import { getSidebarDefaultOpen } from "~/lib/sidebar";
import { billing } from "~/modules/billing/lib/api";
import { DashboardActionBar } from "~/modules/common/layout/dashboard/action-bar";
import { DashboardInset } from "~/modules/common/layout/dashboard/inset";
import { buildOrganizationMenu } from "~/modules/common/layout/dashboard/nav/build-menu";
import { toNavRole } from "~/modules/common/layout/dashboard/nav/config";
import { DashboardSidebar } from "~/modules/common/layout/dashboard/sidebar/index";
import { DashboardSidebarSkeleton } from "~/modules/common/layout/dashboard/sidebar/skeleton";
import { SkipLink } from "~/modules/common/skip-link";
import { InboxNavBadge } from "~/modules/inbox/components/nav-badge";
import { inbox } from "~/modules/inbox/lib/api";
import { ActiveOrganizationProvider } from "~/modules/organization/hooks/active-organization-context";
import { organization } from "~/modules/organization/lib/api";

export default async function DashboardLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{
    organization: string;
  }>;
}) {
  const defaultOpen = await getSidebarDefaultOpen();

  return (
    <SidebarProvider defaultOpen={defaultOpen}>
      <SkipLink />
      <Suspense fallback={<DashboardSidebarSkeleton />}>
        <AuthenticatedOrgSidebar params={params} />
      </Suspense>
      <SidebarInset id="main" tabIndex={-1} className="outline-none">
        <Suspense fallback={<div className="h-14 border-b" />}>
          <AuthenticatedOrgActionBar params={params} />
        </Suspense>
        <DashboardInset>
          <Suspense fallback={<Skeleton className="h-96 w-full" />}>
            <OrganizationScope params={params}>{children}</OrganizationScope>
          </Suspense>
        </DashboardInset>
      </SidebarInset>
    </SidebarProvider>
  );
}

/**
 * Hands the server-resolved organization to client components (see
 * useActiveOrganization) so SSR and hydration agree before the client query
 * cache has it. Same lookup as the sidebar's getWorkspace.
 */
async function OrganizationScope({
  params,
  children,
}: {
  params: Promise<{ organization: string }>;
  children: React.ReactNode;
}) {
  const organizationSlug = (await params).organization;
  const activeOrganization = await getOrganization({ slug: organizationSlug });

  return (
    <ActiveOrganizationProvider organization={activeOrganization}>
      {children}
    </ActiveOrganizationProvider>
  );
}

async function getWorkspace(params: Promise<{ organization: string }>) {
  const session = await getSession();

  if (!session?.user) {
    return redirect(pathsConfig.auth.login);
  }

  const { user } = session;

  const organizationSlug = (await params).organization;
  const activeOrganization = await getOrganization({ slug: organizationSlug });

  if (!activeOrganization) {
    return redirect(pathsConfig.dashboard.user.index);
  }

  const member = await getMemberByUserId({
    organizationId: activeOrganization.id,
    userId: user.id,
  });
  const role = toNavRole(member?.role);
  const items = buildOrganizationMenu({ slug: organizationSlug, role });

  return { user, activeOrganization, organizationSlug, role, items };
}

async function AuthenticatedOrgSidebar({
  params,
}: {
  params: Promise<{ organization: string }>;
}) {
  const { user, activeOrganization, organizationSlug, role } =
    await getWorkspace(params);
  const items = buildOrganizationMenu({
    slug: organizationSlug,
    role,
    badges: { inbox: <InboxNavBadge organizationId={activeOrganization.id} /> },
  });

  const queryClient = getQueryClient();
  queryClient.setQueryData(
    organization.queries.get({ slug: organizationSlug }).queryKey,
    activeOrganization,
  );
  queryClient.setQueryData(
    organization.queries.get({ id: activeOrganization.id }).queryKey,
    activeOrganization,
  );
  await queryClient.query({
    ...billing.queries.summary.get(activeOrganization.id),
    queryFn: () =>
      handle(api.billing.summary.$get, {
        schema: getBillingSummaryResponseSchema,
      })({
        query: { referenceId: activeOrganization.id },
      }),
  });
  // First paint of the Inbox badge; on failure the client query fetches it.
  const counts = await api.organizations[":id"].inbox.counts
    .$get({ param: { id: activeOrganization.id } })
    .then((res) => (res.ok ? res.json() : null))
    .catch(() => null);
  if (counts) {
    queryClient.setQueryData(
      inbox.queries.counts(activeOrganization.id).queryKey,
      counts,
    );
  }

  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <DashboardSidebar
        user={user}
        menu={items}
        organization={activeOrganization}
      />
    </HydrationBoundary>
  );
}

async function AuthenticatedOrgActionBar({
  params,
}: {
  params: Promise<{ organization: string }>;
}) {
  const { items, activeOrganization } = await getWorkspace(params);
  return (
    <DashboardActionBar
      menu={items}
      organization={{
        id: activeOrganization.id,
        slug: activeOrganization.slug,
      }}
    />
  );
}
