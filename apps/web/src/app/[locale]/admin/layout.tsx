import { redirect } from "next/navigation";
import { Suspense } from "react";

import { hasAdminPermission } from "@workspace/auth";
import { Icons } from "@workspace/ui-web/icons";
import { SidebarInset, SidebarProvider } from "@workspace/ui-web/sidebar";
import { Skeleton } from "@workspace/ui-web/skeleton";

import { pathsConfig } from "~/config/paths";
import { getSession } from "~/lib/auth/server";
import { DashboardActionBar } from "~/modules/common/layout/dashboard/action-bar";
import { DashboardInset } from "~/modules/common/layout/dashboard/inset";
import { DashboardSidebar } from "~/modules/common/layout/dashboard/sidebar/index";
import { DashboardSidebarSkeleton } from "~/modules/common/layout/dashboard/sidebar/skeleton";
import { TurboLink } from "~/modules/common/turbo-link";

const menu = [
  {
    label: "admin",
    items: [
      {
        title: "home",
        href: pathsConfig.admin.index,
        icon: <Icons.Home />,
      },
      {
        title: "users",
        href: pathsConfig.admin.users.index,
        exact: false,
        icon: <Icons.UsersRound />,
      },
      {
        title: "organizations",
        href: pathsConfig.admin.organizations.index,
        exact: false,
        icon: <Icons.Building />,
      },
      {
        title: "customers",
        href: pathsConfig.admin.customers.index,
        exact: false,
        icon: <Icons.HandCoins />,
      },
    ],
  },
];

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <SidebarProvider>
      <Suspense fallback={<WorkspaceSkeleton />}>
        <AdminWorkspace>{children}</AdminWorkspace>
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

/**
 * The sidebar and the page stream as one Suspense boundary so they hydrate
 * together; as separate boundaries the page could hydrate and navigate
 * before the sidebar, which then no longer matched the server HTML.
 */
async function AdminWorkspace({ children }: { children: React.ReactNode }) {
  const session = await getSession();

  if (!session?.user) {
    return redirect(pathsConfig.auth.login);
  }

  const { user } = session;

  if (!hasAdminPermission(user)) {
    return redirect(pathsConfig.dashboard.user.index);
  }

  return (
    <>
      <DashboardSidebar
        user={user}
        menu={menu}
        header={
          <TurboLink
            href={pathsConfig.index}
            className="flex items-center gap-3 p-2 transition-[padding] group-data-[collapsible=icon]:p-0.5"
          >
            <Icons.Logo className="text-primary h-8 transition-[width,height]" />
            <Icons.LogoText className="text-foreground h-4 group-data-[collapsible=icon]:hidden" />
          </TurboLink>
        }
      />
      <SidebarInset>
        <DashboardActionBar menu={menu} />
        <DashboardInset>{children}</DashboardInset>
      </SidebarInset>
    </>
  );
}
