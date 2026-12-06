"use client";

import React, { memo } from "react";

import { isKey, useTranslation } from "@workspace/i18n";
import { cn } from "@workspace/ui";
import { Icons } from "@workspace/ui-web/icons";
import {
  SidebarGroup,
  SidebarGroupLabel,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from "@workspace/ui-web/sidebar";
import { SidebarMenu } from "@workspace/ui-web/sidebar";
import { SidebarContent, SidebarHeader } from "@workspace/ui-web/sidebar";
import { Sidebar } from "@workspace/ui-web/sidebar";

import { appConfig } from "~/config/app";
import { pathsConfig } from "~/config/paths";
import { TurboLink } from "~/modules/common/turbo-link";
import {
  NavBadgePill,
  useNavBadge,
} from "~/modules/inbox/components/nav-badge";

import { useMenu } from "./use-menu";

import type { Item, Menu } from "./types";

/** One nav link; a live badge (if any) adds screen-reader text to its name. */
const NavMenuItem = ({
  item,
  title,
  buttonProps,
  organizationId,
}: {
  item: Item;
  title: string;
  buttonProps: React.ComponentProps<typeof SidebarMenuButton>;
  organizationId: string | undefined;
}) => {
  const badge = useNavBadge(item.badge, organizationId);

  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        {...buttonProps}
        render={<TurboLink href={item.href} />}
      >
        {item.icon}
        <span>
          {title}
          {badge && <span className="sr-only"> {badge.label}</span>}
        </span>
        {badge && <NavBadgePill text={badge.text} />}
        {item.menu && (
          <Icons.ChevronRight
            aria-hidden
            className="ms-auto size-4 rtl:-scale-x-100"
          />
        )}
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
};

interface DashboardSidebarProps {
  readonly header?: React.ReactNode;
  readonly menu: Menu;
  readonly organization?: { readonly id: string };
}

/**
 * The navigation column. The workspace switcher and the user menu live in
 * the top bar (#271); the header carries the mark, linking to the site.
 */
export const DashboardSidebar = memo<DashboardSidebarProps>(
  ({ header, menu, organization }) => {
    const { t, i18n } = useTranslation("common");
    const { setOpenMobile } = useSidebar();
    const {
      history,
      onBack,
      onForward,
      currentHref,
      findItemByHref,
      findParentByHref,
      isActive,
    } = useMenu(menu);

    return (
      <Sidebar
        variant="inset"
        collapsible="icon"
        className="top-(--banner-height,0px) h-[calc(100svh-var(--banner-height,0px))]"
      >
        <SidebarHeader>{header ?? <SidebarLogo />}</SidebarHeader>

        <div className="relative h-full overflow-clip">
          {Object.values(history)
            .filter(Boolean)
            .map((href, index) => {
              const item = findItemByHref(href);
              const parentHref = findParentByHref(href);

              const parentItem = parentHref ? findItemByHref(parentHref) : null;
              const currentMenu = item?.menu ?? parentItem?.menu ?? menu;

              return (
                <SidebarContent
                  key={href}
                  className={cn("h-full", {
                    "pointer-events-none absolute inset-x-0 top-0 opacity-0 blur-xs":
                      href !== currentHref,
                    "translate-x-4 rtl:-translate-x-4":
                      href !== currentHref && href === history.next,
                    "-translate-x-4 rtl:translate-x-4":
                      href !== currentHref && href === history.previous,
                  })}
                  style={{
                    transition:
                      index === 0
                        ? "translate 0.2s ease, opacity 0.2s ease, filter 0.2s ease"
                        : "translate 0.2s, opacity 0.2s, filter 0.2s",
                  }}
                  inert={href !== currentHref}
                >
                  {parentHref &&
                    (() => {
                      const title =
                        item?.title && isKey(item.title, i18n, "common")
                          ? t(item.title)
                          : item?.title;

                      return (
                        <div className="px-2">
                          <SidebarMenuButton
                            onClick={onBack}
                            className="-mb-3 justify-between max-md:h-11 pointer-coarse:h-11"
                            tooltip={title}
                          >
                            <Icons.ChevronLeft className="rtl:-scale-x-100" />
                            {title}
                            <div className="size-4 flex-none"></div>
                          </SidebarMenuButton>
                        </div>
                      );
                    })()}
                  {currentMenu.map((group, index) => (
                    <SidebarGroup key={index}>
                      {group.label && (
                        <SidebarGroupLabel className="uppercase">
                          {isKey(group.label, i18n, "common")
                            ? t(group.label)
                            : group.label}
                        </SidebarGroupLabel>
                      )}
                      <SidebarMenu>
                        {group.items.map((item) => {
                          const title = isKey(item.title, i18n, "common")
                            ? t(item.title)
                            : item.title;

                          const active = isActive(item);

                          const props = {
                            tooltip: title,
                            className: "max-md:h-11 pointer-coarse:h-11",
                            onClick: (
                              e: React.MouseEvent<HTMLButtonElement>,
                            ) => {
                              if (active) {
                                e.preventDefault();
                              } else {
                                setOpenMobile(false);
                              }

                              if (item.menu) {
                                onForward(item.href);
                              }
                            },
                            isActive: active,
                          };

                          return (
                            <NavMenuItem
                              key={item.href}
                              item={item}
                              title={title}
                              buttonProps={props}
                              organizationId={organization?.id}
                            />
                          );
                        })}
                      </SidebarMenu>
                    </SidebarGroup>
                  ))}
                </SidebarContent>
              );
            })}
        </div>

        <SidebarRail />
      </Sidebar>
    );
  },
);

/** The mark and wordmark, linking to the site; the wordmark hides when collapsed. */
export const SidebarLogo = () => (
  <TurboLink
    href={pathsConfig.index}
    className="focus-visible:outline-ring flex h-12 items-center gap-2.5 rounded-md px-2 outline-none group-data-[collapsible=icon]:px-0 focus-visible:outline-2 focus-visible:outline-solid"
  >
    {/* The name comes from text, not aria-label (label-in-name). */}
    <span className="sr-only">{appConfig.name}</span>
    <Icons.Logo aria-hidden className="text-primary size-8 shrink-0" />
    <Icons.LogoText
      aria-hidden
      className="text-foreground h-4 group-data-[collapsible=icon]:hidden"
    />
  </TurboLink>
);
