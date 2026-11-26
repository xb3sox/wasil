"use client";
// Sidebar footer user menu — sidebar-07 nav-user pattern (Task 1-a): a kit
// SidebarMenuButton size="lg" trigger (avatar + identity + ChevronsUpDown)
// that collapses to the avatar alone on the icon rail, moved from the topbar
// to the sidebar foot. The dropdown keeps the app's real actions — account
// settings (ISSUE-107), workspace settings (ADMIN-gated, matching the sidebar
// nav item's role matrix), theme toggle and logout — plus the active-role
// chip in the identity header. Logout stays self-contained (own query-client
// clear + store reset).
//
// Demo-role switcher (Task 1-a resume): on DEMO_MODE deployments the menu
// also carries a persona submenu — the same one-click accounts the /login
// DemoPanel offers, one per permission tier — so reviewers can flip the
// session without signing out. Gated on /api/config's demoMode flag, so the
// entry never renders in production (the route hard-blocks there anyway).
//
// The scaffold's optional search-input row is deliberately NOT ported: search
// already has a first-class home in the ⌘K command palette (topbar trigger +
// keybinding) — a second input would desync the two surfaces.

import * as React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTheme } from "next-themes";
import { toast } from "sonner";
import { api, errorMessage, setActiveOrgClientId } from "@/lib/api";
import { can, useApp } from "@/lib/store";
import { useI18n } from "@/lib/i18n";
import { Avatar } from "@/components/shared/ui-bits";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";
import {
  ChevronsUpDown,
  Crown,
  Eye,
  Headset,
  LogOut,
  Moon,
  ServerCog,
  Settings,
  ShieldCheck,
  Sun,
  UserCog,
  UsersRound,
} from "lucide-react";
import { ROLE_KEY } from "./nav-config";
import type { View } from "@/lib/store";

/**
 * Demo personas (DEMO_MODE deployments) — mirrors the login DemoPanel table
 * (auth/demo-panel.tsx): one known-credential account per permission tier,
 * with the same role glyphs and role-aware landing views. Kept local to this
 * menu: the login panel's copy also carries screen chrome (emails, the
 * copy-password chip) this submenu doesn't need.
 */
const DEMO_PERSONAS: { role: string; labelKey: string; icon: React.ComponentType<{ className?: string }>; landing: View }[] = [
  { role: "OWNER", labelKey: "st.roleOwner", icon: Crown, landing: "overview" },
  { role: "PLATFORM", labelKey: "auth.demoPlatform", icon: ServerCog, landing: "platform" },
  { role: "ADMIN", labelKey: "st.roleAdmin", icon: ShieldCheck, landing: "overview" },
  { role: "AGENT_MANAGER", labelKey: "st.roleAgentManager", icon: UserCog, landing: "overview" },
  { role: "SUPPORT_AGENT", labelKey: "st.roleSupportAgent", icon: Headset, landing: "inbox" },
  { role: "VIEWER", labelKey: "st.roleViewer", icon: Eye, landing: "overview" },
];

export function UserMenu() {
  const { t, lang } = useI18n();
  const { isMobile, state } = useSidebar();
  const { resolvedTheme, setTheme } = useTheme();
  const qc = useQueryClient();
  const user = useApp((s) => s.user);
  const activeRole = useApp((s) => s.activeRole);
  const navigate = useApp((s) => s.navigate);
  // Same key/shape as the overview's config query — one shared fetch tells
  // us whether this deployment exposes the demo personas at all.
  const configQ = useQuery({
    queryKey: ["config"],
    queryFn: () => api.config(),
    staleTime: Infinity,
  });
  const demoMode = configQ.data?.demoMode === true;
  // One persona switch at a time — two clicks would race two sessions and
  // two cache wipes against each other.
  const [switchingPersona, setSwitchingPersona] = React.useState(false);

  const switchDemoRole = async (persona: (typeof DEMO_PERSONAS)[number]) => {
    if (switchingPersona) return;
    setSwitchingPersona(true);
    try {
      await api.auth.demoLogin(persona.role);
      const me = await api.auth.me();
      // Session swap mirrors the login flow's applyMe: cancel in-flight
      // fetches, wipe the previous persona's org-scoped cache, seed the fresh
      // ["me"] record, then push the store + URL to the persona's landing
      // view. AppGate's ["me"] effect re-applies the same values when the
      // query updates — the two paths converge, never fight.
      await qc.cancelQueries();
      qc.clear();
      qc.setQueryData(["me"], me);
      useApp.getState().setUser(me.user);
      const m = me.memberships?.find((x) => x.org.id === me.activeOrgId) ?? me.memberships?.[0];
      setActiveOrgClientId(me.activeOrgId ?? null);
      useApp.getState().setActiveOrg(m?.org ?? null, m?.role ?? null);
      useApp.getState().navigate(persona.landing);
      toast.success(t("shellfix.demoRoleSwitched", { role: t(persona.labelKey) }));
    } catch (err) {
      // Nothing was applied client-side — the menu and store keep the
      // current persona; a failed switch must not half-swap the session.
      toast.error(t("common.error"), { description: errorMessage(err) });
    } finally {
      setSwitchingPersona(false);
    }
  };
  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            {/* Label ONLY on the icon rail, where the identity is clipped
                to zero width (ISSUE-101 pattern). Expanded/mobile: NO
                aria-label — name comes from content, satisfying WCAG 2.5.3
                Label-in-Name by construction; a persistent aria-label can't
                embed the visible text reliably (the avatar initials + name
                + email spans concatenate without separators and axe
                word-tokenizes — ISSUE-107 P3-6,
                label-content-name-mismatch). */}
            <SidebarMenuButton
              size="lg"
              title={user?.name}
              aria-label={state === "collapsed" && !isMobile ? t("a11y.userMenu") : undefined}
              className="data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground"
            >
              {/* Shaped pending state — a skeleton circle reads as "loading"
                  instead of a wrong "?" identity during session resolve. */}
              {user ? (
                <Avatar name={user.name} size={32} />
              ) : (
                <Skeleton className="size-8 rounded-full" />
              )}
              <div className="grid min-w-0 flex-1 text-start text-sm leading-tight">
                <span className="truncate font-medium">{user?.name}</span>
                {/* Inline span (not a dir="ltr" block): an LTR block inside
                    the RTL menu resolves its own text-align:start to the LEFT
                    edge. As inline content the email keeps LTR glyph order
                    while aligning to the start edge like every other line. */}
                <span className="truncate text-xs font-normal text-muted-foreground">
                  <span dir="ltr">{user?.email}</span>
                </span>
              </div>
              {/* Sides are physical in Radix popper — flip with the language. */}
              <ChevronsUpDown className="ms-auto shrink-0 text-muted-foreground" />
            </SidebarMenuButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="end"
            side={isMobile ? "bottom" : lang === "ar" ? "left" : "right"}
            sideOffset={4}
            collisionPadding={8}
            className="w-64"
          >
            {/* Identity header — larger avatar anchors the menu; the
                active-workspace role rides as a soft chip (the org switcher
                owns the org identity, this owns the user + their role). */}
            <DropdownMenuLabel className="p-0 font-normal">
              <div className="flex items-center gap-2.5 px-1 py-1.5 text-start text-sm">
                <Avatar name={user?.name ?? "?"} size={36} />
                <div className="min-w-0 flex-1">
                  <div className="truncate font-semibold">{user?.name}</div>
                  <div className="truncate text-xs font-normal text-muted-foreground">
                    <span dir="ltr">{user?.email}</span>
                  </div>
                </div>
                {activeRole && (
                  <Badge variant="soft" className="shrink-0">{t(ROLE_KEY[activeRole])}</Badge>
                )}
              </div>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            {/* The ONE per-user surface (ISSUE-107): the Account view belongs
                to the identity, not the workspace — every role sees it. */}
            <DropdownMenuItem
              onSelect={() => {
                navigate("account");
              }}
            >
              <UserCog aria-hidden />
              {t("auth.accountSettings")}
            </DropdownMenuItem>
            {/* Workspace settings mirror the sidebar nav item's ADMIN gate —
                a lesser role would only bounce off the deep-link guard. */}
            {can(activeRole, "ADMIN") && (
              <DropdownMenuItem
                onSelect={() => {
                  navigate("settings");
                }}
              >
                <Settings aria-hidden />
                {t("nav.settings")}
              </DropdownMenuItem>
            )}
            {/* Theme — the same toggle the topbar button runs (single
                next-themes source, both stay in sync); the label names the
                mode a click will switch TO. */}
            <DropdownMenuItem
              onSelect={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
            >
              {resolvedTheme === "dark" ? <Sun aria-hidden /> : <Moon aria-hidden />}
              {resolvedTheme === "dark" ? t("shellfix.themeLight") : t("shellfix.themeDark")}
            </DropdownMenuItem>
            {/* Demo-role switcher — DEMO_MODE deployments only (config-gated):
                the /login DemoPanel personas, surfaced in-session so every
                permission tier can be reviewed without signing out. The
                kit's SubTrigger appends the direction-aware chevron. */}
            {demoMode && (
              <DropdownMenuSub>
                <DropdownMenuSubTrigger disabled={switchingPersona}>
                  <UsersRound aria-hidden />
                  {t("shellfix.demoRole")}
                </DropdownMenuSubTrigger>
                <DropdownMenuSubContent className="w-56">
                  {DEMO_PERSONAS.map((persona) => (
                    <DropdownMenuItem
                      key={persona.role}
                      disabled={switchingPersona}
                      onSelect={() => void switchDemoRole(persona)}
                    >
                      <persona.icon aria-hidden />
                      {t(persona.labelKey)}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuSubContent>
              </DropdownMenuSub>
            )}
            {/* Destructive actions always sit below a separator. */}
            <DropdownMenuSeparator />
            <DropdownMenuItem
              variant="destructive"
              /* onSelect: Radix's menu-selection API — fires for pointer AND
                 keyboard, and coordinates menu-close timing. */
              onSelect={() => {
                void api.auth
                  .logout()
                  .catch((err) => {
                    toast.error(t("common.error"), { description: errorMessage(err) });
                  })
                  .finally(() => {
                    // Always clear local state — never keep the previous
                    // account's cached data (agents, usage, …) around.
                    qc.clear();
                    qc.setQueryData(["me"], { user: null, memberships: [], activeOrgId: null });
                    setActiveOrgClientId(null);
                    useApp.getState().setUser(null);
                    useApp.getState().setActiveOrg(null, null);
                    useApp.getState().navigate("overview");
                  });
              }}
            >
              <LogOut aria-hidden />
              {t("auth.signOut")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
