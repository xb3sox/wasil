"use client";

import { useParams, usePathname } from "next/navigation";
import React, { memo, useCallback, useState } from "react";

import { isKey, useTranslation } from "@workspace/i18n";
import { cn } from "@workspace/ui";
import { Icons } from "@workspace/ui-web/icons";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuAction,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  SidebarRail,
  useSidebar,
} from "@workspace/ui-web/sidebar";

import { appConfig } from "~/config/app";
import { pathsConfig } from "~/config/paths";
import { TurboLink } from "~/modules/common/turbo-link";
import {
  NavBadgePill,
  useNavBadge,
} from "~/modules/inbox/components/nav-badge";

import type { Item, Menu } from "./types";

/** One nav link; a live badge (if any) also becomes its accessible name. */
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
        aria-label={badge?.label}
        render={<TurboLink href={item.href} />}
      >
        {item.icon}
        <span>{title}</span>
        {badge && <NavBadgePill text={badge.text} />}
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
};

/**
 * A parent entry with children, as an inline collapsible group (shadcn
 * sidebar-07): the row navigates to the parent's own href and opens the
 * group; the chevron toggles without navigating. The children stay in the
 * same list — the sidebar never swaps to a sub-menu (#287).
 */
const NavParentItem = ({
  item,
  title,
  isItemActive,
  organizationId,
  onNavigate,
}: {
  item: Item;
  title: string;
  isItemActive: (item: Item) => boolean;
  organizationId: string | undefined;
  onNavigate: () => void;
}) => {
  const { t, i18n } = useTranslation("common");
  const badge = useNavBadge(item.badge, organizationId);
  const hasActiveChild = Boolean(
    item.menu?.some((group) => group.items.some(isItemActive)),
  );
  const [open, setOpen] = useState(hasActiveChild);

  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        tooltip={title}
        isActive={hasActiveChild}
        aria-expanded={open}
        render={<TurboLink href={item.href} />}
        onClick={() => {
          // The row navigates (TurboLink) and shows the children.
          setOpen(true);
          onNavigate();
        }}
      >
        {item.icon}
        <span>{title}</span>
        {badge && <NavBadgePill text={badge.text} />}
      </SidebarMenuButton>
      <SidebarMenuAction
        aria-label={t("toggle")}
        aria-expanded={open}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOpen((value) => !value);
        }}
      >
        <Icons.ChevronDown
          aria-hidden
          className={cn(
            "transition-transform duration-(--duration-micro)",
            open && "rotate-180",
          )}
        />
      </SidebarMenuAction>
      {item.menu && open && (
        <SidebarMenuSub>
          {item.menu.map((group, groupIndex) => (
            <React.Fragment key={groupIndex}>
              {group.items.map((child) => {
                const childTitle = isKey(child.title, i18n, "common")
                  ? t(child.title)
                  : child.title;
                return (
                  <SidebarMenuSubItem key={child.href}>
                    <SidebarMenuSubButton
                      isActive={isItemActive(child)}
                      render={<TurboLink href={child.href} />}
                      onClick={onNavigate}
                    >
                      <span>{childTitle}</span>
                    </SidebarMenuSubButton>
                  </SidebarMenuSubItem>
                );
              })}
            </React.Fragment>
          ))}
        </SidebarMenuSub>
      )}
    </SidebarMenuItem>
  );
};

interface DashboardSidebarProps {
  readonly header?: React.ReactNode;
  readonly menu: Menu;
  readonly organization?: { readonly id: string };
}

/**
 * The navigation column. One flat list, always (#287): the main nav never
 * swaps to a sub-menu; entries with children collapse in place (sidebar-07)
 * and Settings keeps its sub-nav inside the page. The workspace switcher and
 * the user menu live in the sticky top bar (#271, sidebar-16).
 */
export const DashboardSidebar = memo<DashboardSidebarProps>(
  ({ header, menu, organization }) => {
    const { t, i18n } = useTranslation("common");
    const { isMobile, setOpenMobile } = useSidebar();
    const pathname = usePathname();
    const params = useParams();

    // Path without the locale segment, matching how nav hrefs are built.
    const normalizedPathname = pathname.replace(
      `/${params.locale?.toString()}`,
      "",
    );

    const isItemActive = useCallback(
      (item: Item) => {
        const exact = item.exact ?? true;
        return exact
          ? normalizedPathname === item.href
          : normalizedPathname.startsWith(item.href);
      },
      [normalizedPathname],
    );

    const closeOrNothing = useCallback(() => {
      if (isMobile) setOpenMobile(false);
    }, [isMobile, setOpenMobile]);

    return (
      <Sidebar
        variant="inset"
        collapsible="icon"
        className="top-(--banner-height,0px) h-[calc(100svh-var(--banner-height,0px))]"
      >
        <SidebarHeader>{header ?? <SidebarLogo />}</SidebarHeader>

        <SidebarContent>
          {menu.map((group, index) => (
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

                  if (!item.menu) {
                    return (
                      <NavMenuItem
                        key={item.href}
                        item={item}
                        title={title}
                        organizationId={organization?.id}
                        buttonProps={{
                          tooltip: title,
                          className: "max-md:h-11 pointer-coarse:h-11",
                          onClick: (e) => {
                            if (isItemActive(item)) {
                              e.preventDefault();
                            } else {
                              closeOrNothing();
                            }
                          },
                          isActive: isItemActive(item),
                        }}
                      />
                    );
                  }

                  return (
                    <NavParentItem
                      key={item.href}
                      item={item}
                      title={title}
                      isItemActive={isItemActive}
                      organizationId={organization?.id}
                      onNavigate={closeOrNothing}
                    />
                  );
                })}
              </SidebarMenu>
            </SidebarGroup>
          ))}
        </SidebarContent>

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
