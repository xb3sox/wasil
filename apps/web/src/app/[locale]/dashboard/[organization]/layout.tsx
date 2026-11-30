import { dehydrate, HydrationBoundary } from "@tanstack/react-query";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { getBillingSummaryResponseSchema } from "@workspace/api/schema";
import { handle } from "@workspace/api/utils";
import { Member, toMemberRole } from "@workspace/auth";
import { Icons } from "@workspace/ui-web/icons";
import { SidebarInset, SidebarProvider } from "@workspace/ui-web/sidebar";
import { Skeleton } from "@workspace/ui-web/skeleton";

import { pathsConfig } from "~/config/paths";
import { api } from "~/lib/api/server";
import { authClient } from "~/lib/auth/client";
import {
  getMemberByUserId,
  getOrganization,
  getSession,
} from "~/lib/auth/server";
import { getQueryClient } from "~/lib/query/server";
import { billing } from "~/modules/billing/lib/api";
import { DashboardActionBar } from "~/modules/common/layout/dashboard/action-bar";
import { DashboardInset } from "~/modules/common/layout/dashboard/inset";
import { DashboardSidebar } from "~/modules/common/layout/dashboard/sidebar/index";
import { DashboardSidebarSkeleton } from "~/modules/common/layout/dashboard/sidebar/skeleton";
import { ActiveOrganizationProvider } from "~/modules/organization/hooks/active-organization-context";
import { organization } from "~/modules/organization/lib/api";

import type { Menu } from "~/modules/common/layout/dashboard/sidebar/types";

const menu = ({
  slug,
  member,
}: {
  slug: string;
  member: Member | null;
}): Menu => [
  {
    label: "platform",
    items: [
      {
        title: "home",
        href: pathsConfig.dashboard.organization(slug).index,
        icon: <Icons.Home />,
      },
      {
        title: "inbox",
        href: pathsConfig.dashboard.organization(slug).inbox.index,
        icon: <Icons.Inbox />,
        exact: false,
      },
      {
        title: "leads",
        href: pathsConfig.dashboard.organization(slug).leads,
        icon: <Icons.UserRoundPlus />,
      },
      {
        title: "appointments",
        href: pathsConfig.dashboard.organization(slug).appointments,
        icon: <Icons.Calendar />,
      },
      {
        title: "agents",
        href: pathsConfig.dashboard.organization(slug).agents.index,
        icon: <Icons.Brain />,
      },
      {
        title: "channels",
        href: pathsConfig.dashboard.organization(slug).channels,
        icon: <Icons.Plug />,
      },
    ],
  },
  {
    label: "organization",
    items: [
      {
        title: "settings",
        href: pathsConfig.dashboard.organization(slug).settings.index,
        icon: <Icons.Settings />,
        menu: [
          {
            items: [
              {
                title: "general",
                href: pathsConfig.dashboard.organization(slug).settings.index,
                icon: <Icons.Settings />,
              },
              ...(authClient.organization.checkRolePermission({
                permissions: {
                  billing: ["read"],
                },
                role: toMemberRole(member?.role),
              })
                ? [
                    {
                      title: "billing",
                      href: pathsConfig.dashboard.organization(slug).settings
                        .billing,
                      icon: <Icons.CreditCard />,
                    },
                  ]
                : []),
            ],
          },
        ],
      },
      {
        title: "members",
        href: pathsConfig.dashboard.organization(slug).members,
        icon: <Icons.UsersRound />,
      },
    ],
  },
];

export default function DashboardLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{
    organization: string;
  }>;
}) {
  return (
    <SidebarProvider>
      <Suspense fallback={<WorkspaceSkeleton />}>
        <OrganizationWorkspace params={params}>
          {children}
        </OrganizationWorkspace>
      </Suspense>
    </SidebarProvider>
  );
}

function WorkspaceSkeleton() {
  return (
    <>
      <DashboardSidebarSkeleton />
      <SidebarInset>
        <div className="h-14 border-b" />
        <DashboardInset>
          <Skeleton className="h-96 w-full" />
        </DashboardInset>
      </SidebarInset>
    </>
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

  const items = menu({
    slug: organizationSlug,
    member: await getMemberByUserId({
      organizationId: activeOrganization.id,
      userId: user.id,
    }),
  });

  return { user, activeOrganization, organizationSlug, items };
}

/**
 * The sidebar, action bar and page stream as one Suspense boundary, so they
 * hydrate together and the page (a nested boundary) never hydrates before
 * the sidebar. As separate boundaries the page could hydrate and navigate
 * first; React then hydrated the sidebar and breadcrumbs under the new
 * pathname, which no longer matched the server HTML (React #418).
 *
 * The page also gets the server-resolved organization (see
 * useActiveOrganization) and the seeded query cache.
 */
async function OrganizationWorkspace({
  params,
  children,
}: {
  params: Promise<{ organization: string }>;
  children: React.ReactNode;
}) {
  const { user, activeOrganization, organizationSlug, items } =
    await getWorkspace(params);

  const queryClient = getQueryClient();
  queryClient.setQueryData(
    organization.queries.get({ slug: organizationSlug }).queryKey,
    activeOrganization,
  );
  queryClient.setQueryData(
    organization.queries.get({ id: activeOrganization.id }).queryKey,
    activeOrganization,
  );
  // Awaited on purpose: a streamed (pending) summary can resolve before the
  // client hydrates, so the account switcher would render the plan where the
  // server rendered its skeleton.
  await queryClient.query({
    ...billing.queries.summary.get(activeOrganization.id),
    queryFn: () =>
      handle(api.billing.summary.$get, {
        schema: getBillingSummaryResponseSchema,
      })({
        query: { referenceId: activeOrganization.id },
      }),
  });

  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <DashboardSidebar
        user={user}
        menu={items}
        organization={activeOrganization}
      />
      <SidebarInset>
        <DashboardActionBar menu={items} />
        <DashboardInset>
          <ActiveOrganizationProvider organization={activeOrganization}>
            <Suspense fallback={<Skeleton className="h-96 w-full" />}>
              {children}
            </Suspense>
          </ActiveOrganizationProvider>
        </DashboardInset>
      </SidebarInset>
    </HydrationBoundary>
  );
}
