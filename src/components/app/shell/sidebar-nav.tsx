"use client";
// Sidebar navigation — grouped nav built on the official shadcn/ui Sidebar
// kit (sidebar-07 pattern). Item filtering (role/platform gates) happens in
// AppShell before the items prop arrives; the NAV single-source contract
// (items/view/onNavigate/unreadEscalations props) is unchanged.
//
// Task 1-a (sidebar-07 port): every SECTION is now a collapsible group — the
// sidebar-07 nav-main Collapsible pattern, lifted from item level (the
// scaffold folds sub-items) to group level (our nav-config data is grouped
// flat items with no sub-level). The SidebarGroupLabel doubles as the
// CollapsibleTrigger (chevron rotates on open), so long sections fold away
// without scrolling. Groups boot open (uncontrolled defaultOpen) and snap
// open/closed exactly like the official scaffold — no height animation to
// fight on mount.
//
// Migration notes carried from Task 5-a:
// - The start-edge accent bar was dropped in favor of the kit's isActive
//   treatment (bg-sidebar-accent + font-medium) for kit consistency.
// - Item height keeps the app's touch-target decision (h-11 mobile / h-10
//   desktop) via layout-only className; the kit's icon-collapse `size-8!`
//   still wins when the rail collapses.
// - Tooltips (icon mode) localize AND mirror: side flips with the sidebar's
//   physical side (AR sidebar sits on the right → tooltip pops left), using
//   the kit tooltip prop's TooltipContent pass-through.
// - The inbox unread badge is the kit's SidebarMenuBadge (absolute, end-edge,
//   auto-hidden when the rail collapses); a collapsed-only warning dot keeps
//   the unread signal alive on the icon rail.
// - The group-label trigger is display:none on the icon rail (the kit's
//   opacity/-mt pair alone would leave an invisible focusable button there).
// - The trigger row keeps the app's mobile touch-target rule (h-11 = 44px in
//   the drawer, h-8 from sm+ on the desktop rail) — it is a real button now,
//   not a passive label.

import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar";
import { useI18n } from "@/lib/i18n";
import { fmtNumber } from "@/lib/format";
import { ChevronDown } from "lucide-react";
import type { NavItem } from "./nav-config";
import { GROUP_LABEL } from "./nav-config";
import type { View } from "@/lib/store";

export function SidebarNav({
  items,
  view,
  onNavigate,
  unreadEscalations,
}: {
  items: NavItem[];
  view: View;
  onNavigate: (view: View) => void;
  unreadEscalations: number;
}) {
  const { t, lang } = useI18n();
  const groups: NavItem["group"][] = ["work", "intelligence", "business", "admin"];
  return (
    <nav aria-label={t("a11y.mainNav")} className="flex flex-col">
      {groups.map((g) => {
        const gItems = items.filter((i) => i.group === g);
        if (!gItems.length) return null;
        return (
          <Collapsible key={g} defaultOpen asChild className="group/collapsible">
            <SidebarGroup>
              <SidebarGroupLabel asChild>
                <CollapsibleTrigger className="h-11 w-full text-start sm:h-8 group-data-[collapsible=icon]:hidden">
                  <span>{t(GROUP_LABEL[g])}</span>
                  {/* Direction-neutral glyph: a down chevron rotating 180°
                      reads "folded/unfolded" in RTL and LTR alike. The label
                      kit styles its svg children ([&>svg]:size-4). Mobile
                      height matches the items' h-11 touch-target row so the
                      fold control stays a 44px target in the drawer. */}
                  <ChevronDown
                    aria-hidden
                    className="ms-auto text-muted-foreground transition-transform duration-200 group-data-[state=open]/collapsible:rotate-180"
                  />
                </CollapsibleTrigger>
              </SidebarGroupLabel>
              <CollapsibleContent>
                <SidebarGroupContent>
                  <SidebarMenu>
                    {gItems.map((item) => {
                      const active = view === item.view || (view === "agent-detail" && item.view === "agents");
                      return (
                        <SidebarMenuItem key={item.view}>
                          <SidebarMenuButton
                            onClick={() => onNavigate(item.view)}
                            isActive={active}
                            aria-current={active ? "page" : undefined}
                            tooltip={{
                              children: t(item.labelKey),
                              // Mirror the pop-out with the sidebar's physical side:
                              // an AR (right-edge) rail must point tooltips left.
                              side: lang === "ar" ? "left" : "right",
                            }}
                            className="h-11 sm:h-10"
                          >
                            <item.icon aria-hidden />
                            <span>{t(item.labelKey)}</span>
                          </SidebarMenuButton>
                          {item.view === "inbox" && unreadEscalations > 0 && (
                            <>
                              <SidebarMenuBadge className="rounded-full bg-warning/10 tabular-nums text-warning">
                                {unreadEscalations > 9 ? "9+" : fmtNumber(unreadEscalations, lang)}
                              </SidebarMenuBadge>
                              {/* Rail indicator — the kit badge hides on icon
                                  collapse; a decorative pip on the item corner
                                  keeps the unread signal visible there. */}
                              <span
                                aria-hidden
                                className="absolute end-0.5 top-1 hidden size-1.5 rounded-full bg-warning group-data-[collapsible=icon]:block"
                              />
                            </>
                          )}
                        </SidebarMenuItem>
                      );
                    })}
                  </SidebarMenu>
                </SidebarGroupContent>
              </CollapsibleContent>
            </SidebarGroup>
          </Collapsible>
        );
      })}
    </nav>
  );
}
