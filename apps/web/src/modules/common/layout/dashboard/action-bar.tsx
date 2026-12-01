"use client";

import { Fragment } from "react";

import { isKey, useTranslation } from "@workspace/i18n";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@workspace/ui-web/breadcrumb";
import { Separator } from "@workspace/ui-web/separator";
import { SidebarTrigger } from "@workspace/ui-web/sidebar";

import { TurboLink } from "~/modules/common/turbo-link";
import { NotificationBell } from "~/modules/inbox/components/notification-bell";

import { CommandPalette } from "./palette/command-palette";
import { useMenu } from "./sidebar/use-menu";

import type { Item, Menu } from "./sidebar/types";

const findActivePath = (
  menu: Menu,
  isActive: (item: Item) => boolean,
): Item[] | null => {
  for (const group of menu) {
    for (const item of group.items) {
      if (item.menu) {
        const activeChildPath = findActivePath(item.menu, isActive);
        if (activeChildPath) {
          const firstChildHref = item.menu[0]?.items[0]?.href;
          const activeChildHref = activeChildPath[0]?.href;

          if (
            firstChildHref &&
            activeChildHref === firstChildHref &&
            item.href === firstChildHref
          ) {
            return [item];
          }

          return [item, ...activeChildPath];
        }
      }

      if (isActive(item)) {
        // A sub-nav page (Settings -> Team) keeps its own crumb.
        const page = item.pages?.find(
          (child) => child.href !== item.href && isActive(child),
        );
        return page ? [item, page] : [item];
      }
    }
  }

  return null;
};

export const DashboardActionBar = ({
  menu,
  organization,
}: {
  menu: Menu;
  organization?: { id: string; slug: string };
}) => {
  const { t, i18n } = useTranslation("common");
  const { isActive } = useMenu(menu);

  const breadcrumbs = findActivePath(menu, isActive);

  const last = breadcrumbs?.at(-1);

  return (
    // Sticky top bar (shadcn sidebar-16 pattern, MIT): trigger and a
    // start-aligned breadcrumb, then search and notifications at the end.
    <header className="bg-background/95 supports-backdrop-filter:bg-background/80 sticky top-(--banner-height,0px) z-10 flex h-14 w-full shrink-0 items-center gap-2 border-b px-3 backdrop-blur md:rounded-t-xl md:px-4">
      <SidebarTrigger className="max-md:size-11 pointer-coarse:size-11" />
      <Separator
        orientation="vertical"
        className="me-1 data-[orientation=vertical]:h-4"
      />
      <div className="min-w-0 flex-1 overflow-hidden">
        {breadcrumbs ? (
          <Breadcrumb>
            <BreadcrumbList>
              {breadcrumbs.length > 1 &&
                breadcrumbs.slice(0, -1).map((item, index, array) => (
                  <Fragment key={item.href}>
                    <BreadcrumbItem>
                      <BreadcrumbLink
                        render={
                          <TurboLink href={item.href}>
                            {isKey(item.title, i18n, "common")
                              ? t(item.title)
                              : item.title}
                          </TurboLink>
                        }
                      />
                    </BreadcrumbItem>
                    {index < array.length - 1 && <BreadcrumbSeparator />}
                  </Fragment>
                ))}

              {last && (
                <>
                  {breadcrumbs.length > 1 && <BreadcrumbSeparator />}
                  <BreadcrumbItem>
                    <BreadcrumbPage>
                      {isKey(last.title, i18n, "common")
                        ? t(last.title)
                        : last.title}
                    </BreadcrumbPage>
                  </BreadcrumbItem>
                </>
              )}
            </BreadcrumbList>
          </Breadcrumb>
        ) : null}
      </div>

      <div className="flex items-center gap-1">
        <CommandPalette menu={menu} organization={organization} />
        {organization ? (
          <NotificationBell
            organizationId={organization.id}
            organizationSlug={organization.slug}
          />
        ) : null}
      </div>
    </header>
  );
};
