"use client";
import * as React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, errorMessage, setActiveOrgClientId } from "@/lib/api";
import { useApp, can, isView, viewToQuery } from "@/lib/store";
import { pluralAr, useI18n } from "@/lib/i18n";
import { useTheme } from "next-themes";
import { Button } from "@/components/ui/button";
import { ButtonGroup } from "@/components/ui/button-group";
import {
  TooltipProvider,
} from "@/components/ui/tooltip";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarRail,
  SidebarTrigger,
} from "@/components/ui/sidebar";
import { toast } from "sonner";
import { BrandMark } from "@/components/shared/brand-mark";
import type { MembershipDTO, NotificationDTO } from "@/lib/types";
import { Moon, Radar, Sun } from "lucide-react";
import { planOf } from "@/lib/plans";
import { fmtNumber } from "@/lib/format";
import { NAV, MIN_ROLE_BY_VIEW, isPlatformGated } from "./shell/nav-config";
import { ViewHost } from "./shell/view-host";
import { NotificationsBell } from "./shell/notifications-bell";
import { UserMenu } from "./shell/user-menu";
import { OrgSwitcher } from "./shell/org-switcher";
import { SidebarNav } from "./shell/sidebar-nav";
import { UsageCard } from "./shell/usage-card";
import { TrialBanner, type Banner } from "./shell/trial-banner";
import { CommandPalette, CommandPaletteTrigger, useCommandPaletteKey } from "./command-palette";
import { MissionWidget } from "./mission/mission-widget";

export function AppShell() {
  const { t, lang, setLang } = useI18n();
  const { resolvedTheme, setTheme } = useTheme();
  // Selector form: the shell re-rendered on EVERY store change (sidebar,
  // nav, org-selector flag…), re-rendering the entire mounted view tree.
  // Actions are stable create-time references — safe to select directly.
  const view = useApp((s) => s.view);
  const user = useApp((s) => s.user);
  const activeOrg = useApp((s) => s.activeOrg);
  const activeRole = useApp((s) => s.activeRole);
  const isPlatformAdmin = !!useApp((s) => s.user)?.isPlatformAdmin;
  // Desktop rail expansion (⌘B / SidebarTrigger) — separate from the mobile
  // drawer flag so navigation can close the drawer without collapsing the rail.
  const sidebarOpen = useApp((s) => s.sidebarOpen);
  const sidebarMobileOpen = useApp((s) => s.sidebarMobileOpen);
  const deepConversationId = useApp((s) => s.conversationId);
  const deepAgentId = useApp((s) => s.agentId);
  const navigate = useApp((s) => s.navigate);
  // Mission Control sheet (session-level flag; the widget owns the panel,
  // the sidebar/topbar entries raise the same flag — ISSUE-105 discoverability).
  const missionOpen = useApp((s) => s.missionOpen);
  const setMissionOpen = useApp((s) => s.setMissionOpen);
  const setSidebarOpen = useApp((s) => s.setSidebarOpen);
  const setSidebarMobileOpen = useApp((s) => s.setSidebarMobileOpen);
  const setActiveOrg = useApp((s) => s.setActiveOrg);
  const qc = useQueryClient();

  const usage = useQuery({
    queryKey: ["usage-summary"],
    queryFn: () => api.usage.summary(),
    staleTime: 30_000,
  });

  const membershipsQ = useQuery({
    queryKey: ["memberships"],
    queryFn: () => api.org.memberships(),
    enabled: true,
    staleTime: 60_000,
  });
  const memberships = membershipsQ.data ?? [];

  // ── Notification bell ────────────────────────────────────────────────────
  // Polls every 20s while signed in. Failures stay silent (empty bell) — a
  // broken feed must never block the dashboard; polling reconciles later.
  const [notifOpen, setNotifOpen] = React.useState(false);
  // ⌘K palette — one global Dialog instance at the shell root; the keybinding
  // hook and the topbar trigger both toggle this state.
  const [paletteOpen, setPaletteOpen] = React.useState(false);
  useCommandPaletteKey(React.useCallback(() => setPaletteOpen((o) => !o), []));
  // Trial/quota banner dismissal — per-page-load (NOT persisted), keyed to the
  // banner kind so a NEW, more severe condition still surfaces after a dismiss.
  const [dismissedBanner, setDismissedBanner] = React.useState<string | null>(null);
  // Mobile topbar page context (md:hidden title): the label of the current
  // view — agent-detail maps to the agents nav item, matching the sidebar's
  // active-state rule in sidebar-nav.
  const currentLabelKey =
    NAV.find((n) => n.view === view || (view === "agent-detail" && n.view === "agents"))?.labelKey ??
    (view === "account" ? "auth.accountSettings" : "nav.overview");
  const notifQ = useQuery({
    queryKey: ["notifications"],
    queryFn: () => api.notifications.list(),
    refetchInterval: 20_000,
    enabled: !!user,
  });
  const notifications = notifQ.data?.notifications ?? [];
  const unreadCount = notifQ.data?.unreadCount ?? 0;
  // Inbox nav badge (light) — unread escalations only, derived from the data
  // the bell already polls; no extra request.
  const unreadEscalations = notifications.filter((n) => !n.read && n.type === "ESCALATION").length;

  const markAllNotificationsRead = async () => {
    try {
      await api.notifications.markRead(undefined, true);
      await qc.invalidateQueries({ queryKey: ["notifications"] });
    } catch {
      /* silent — refetch on next poll reconciles */
    }
  };

  const openNotification = async (n: NotificationDTO) => {
    setNotifOpen(false);
    if (!n.read) {
      try {
        await api.notifications.markRead([n.id]);
        await qc.invalidateQueries({ queryKey: ["notifications"] });
      } catch {
        /* silent — navigation still proceeds */
      }
    }
    // LEAD/ESCALATION/APPOINTMENT rows carry a conversation id in resourceRef;
    // deep-link the inbox through the store (mirrors ?view=inbox&conv=…).
    // Roles matrix: the bell is VIEWER-visible, but inbox is SUPPORT_AGENT+ —
    // landing a lesser role on a gated view would just trigger the deep-link
    // bounce toast, so observers go to their dashboard root instead.
    if (n.resourceRef) {
      if (can(useApp.getState().activeRole, "SUPPORT_AGENT")) navigate("inbox", { conversationId: n.resourceRef });
      else navigate("overview");
    }
  };

  // URL ⇄ view sync: a hard refresh (or shared link) on ?view=… reopens that
  // view; browser Back/Forward walk through the dashboard views the user
  // visited. applyNavigation is popstate-safe (no push, no dirty check).
  React.useEffect(() => {
    const applyFromLocation = () => {
      const sp = new URLSearchParams(window.location.search);
      const v = sp.get("view");
      const s = useApp.getState();
      if (!isView(v)) {
        // Popped (or landed) on a bare URL — Overview is the dashboard root.
        if (s.view !== "overview") s.applyNavigation("overview");
        return;
      }
      // Deep-link guards: the sidebar hides gated views, but a shared or
      // bookmarked URL would still boot straight into them. Bounce to Overview
      // (replaceState — the gated URL must not linger in history) and say why.
      // Platform view additionally requires Wasil-staff status on the account.
      if (!can(s.activeRole, MIN_ROLE_BY_VIEW[v]) || (isPlatformGated(v) && !s.user?.isPlatformAdmin)) {
        s.applyNavigation("overview");
        try {
          window.history.replaceState({ wasilView: true }, "", viewToQuery("overview"));
        } catch {
          /* opaque origin — the state redirect still applies */
        }
        toast(t("shellfix.noAccess"));
        return;
      }
      const agentId = sp.get("agent");
      const conversationId = sp.get("conv");
      if (s.view === v && s.agentId === (agentId ?? null) && s.conversationId === (conversationId ?? null)) return;
      s.applyNavigation(v, { agentId: agentId ?? undefined, conversationId: conversationId ?? undefined });
    };
    applyFromLocation();
    window.addEventListener("popstate", applyFromLocation);
    return () => window.removeEventListener("popstate", applyFromLocation);
  }, [t]);

  // Role-change guard: switching into a workspace whose active role no longer
  // satisfies the current view's gate (e.g. an ADMIN membership → VIEWER one)
  // must not keep rendering a view the new role cannot open. The org-switch
  // flow already navigates to Overview — this covers every other path and
  // repairs the URL to match. Platform view additionally requires
  // Wasil-staff status, so losing it bounces the same way.
  React.useEffect(() => {
    if (!activeRole) return; // role unresolved — nothing to enforce yet
    const s = useApp.getState();
    if (can(activeRole, MIN_ROLE_BY_VIEW[s.view]) && !(isPlatformGated(s.view) && !s.user?.isPlatformAdmin)) return;
    s.applyNavigation("overview");
    try {
      window.history.replaceState({ wasilView: true }, "", viewToQuery("overview"));
    } catch {
      /* opaque origin — the state redirect still applies */
    }
    toast(t("shellfix.noAccess"));
  }, [activeRole, t]);

  // One switch at a time — double-clicking two memberships races two POSTs
  // and two full-cache invalidations against each other.
  const [switchingOrg, setSwitchingOrg] = React.useState(false);
  const switchOrg = async (m: MembershipDTO) => {
    if (m.org.id === activeOrg?.id || switchingOrg) return;
    setSwitchingOrg(true);
    try {
      await api.org.switch(m.org.id);
      setActiveOrgClientId(m.org.id);
      setActiveOrg(m.org, m.role);
      // Reset navigation BEFORE invalidating: agent-detail/inbox selections
      // point at the previous org's rows — their org-scoped queries would 404
      // and leave permanent retry-forever error screens.
      useApp.getState().navigate("overview");
      // Refetch everything — every view is scoped to the active org.
      await qc.invalidateQueries();
      toast.success(t("org.switched", { name: m.org.name }));
    } catch (err) {
      // On failure nothing is reverted — the current org stays active.
      toast.error(t("org.switchFailed"), { description: errorMessage(err) });
    } finally {
      setSwitchingOrg(false);
    }
  };

  const items = NAV.filter((n) => can(activeRole, n.minRole) && (!n.requiresPlatformAdmin || isPlatformAdmin));
  const plan = activeOrg ? planOf(activeOrg.plan) : null;
  const usageRatio = usage.data ? usage.data.usedMessages / Math.max(1, usage.data.limitMessages) : 0;

  // ── Trial/quota banner ───────────────────────────────────────────────────
  // One dismissible row above <main>; highest-severity condition wins:
  // expired trial → trial ending soon (≤14d) → heavy quota use (≥85%).
  // Trial banners gate on trialEndsAt != null (belt & braces with the plan id).
  const trialEndsAt = usage.data?.trialEndsAt ?? null;
  const daysLeft = trialEndsAt ? Math.ceil((new Date(trialEndsAt).getTime() - Date.now()) / 86_400_000) : null;
  let banner: Banner | null = null;
  if (usage.data?.trialExpired) {
    banner = { kind: "trial-expired", tone: "destructive", body: t("banner.trialEnded"), cta: true };
  } else if (plan?.id === "TRIAL" && trialEndsAt != null && daysLeft != null && daysLeft >= 1 && daysLeft <= 14) {
    const key = pluralAr(daysLeft, { one: "banner.trialEndsOne", few: "banner.trialEndsFew", many: "banner.trialEndsMany" });
    banner = { kind: "trial-ending", tone: "warning", body: t(key, { days: daysLeft }) };
  } else if (usage.data && usage.data.limitMessages > 0 && usageRatio >= 0.85) {
    banner = {
      kind: "quota",
      tone: "warning",
      cta: true,
      progress: Math.min(100, usageRatio * 100),
      body: `${t("banner.quotaTitle", { pct: Math.round(usageRatio * 100) })} · ${t("usage.ofLimit", {
        used: fmtNumber(usage.data.usedMessages, lang),
        limit: fmtNumber(usage.data.limitMessages, lang),
      })}`,
    };
  }
  const bannerVisible = banner && banner.kind !== dismissedBanner;

  return (
    // Official shadcn/ui Sidebar kit (sidebar-07 pattern, Task 1-a: inset /
    // floating shell). Two store flags — desktop expansion (open/onOpenChange)
    // and the mobile drawer (openMobile/onOpenChangeMobile): navigate() resets
    // only the drawer, so the expanded rail survives navigation, and the rail
    // boots expanded while the drawer boots closed. The kit registers the
    // ⌘B / ctrl+B toggle.
    <SidebarProvider
      open={sidebarOpen}
      onOpenChange={setSidebarOpen}
      openMobile={sidebarMobileOpen}
      onOpenChangeMobile={setSidebarMobileOpen}
      // 16rem = kit default: the inset variant's p-2 container padding eats
      // 16px of it, keeping item text at the previous 15rem full-bleed width.
      style={{ "--sidebar-width": "16rem" } as React.CSSProperties}
      className="h-dvh overflow-hidden bg-background"
    >
      {/* ONE global TooltipProvider (ISSUE-101 B3b): the kit Tooltip no longer
          bundles a provider per instance, so every tooltip in every view
          (plus the mission widget) shares this context + its timing. */}
      <TooltipProvider delayDuration={0}>
      {/* Skip link — first focusable element, visible only on focus. */}
      <a
        href="#main-scroll"
        className="sr-only focus:not-sr-only focus:fixed focus:start-2 focus:top-2 focus:z-50 focus:rounded-lg focus:bg-primary focus:px-3 focus:py-2 focus:text-sm focus:font-semibold focus:text-primary-foreground"
      >
        {t("a11y.skipToContent")}
      </a>

      {/* Sidebar — side mirrors the UI language (old Sheet logic): the AR
          shell docks it on the right edge. mobileTitle/Description keep the
          drawer's dialog a11y localized (kit defaults are English).
          variant="inset" + the child classes below give the sidebar-07
          floating-card container: the kit wraps the fixed panel in p-2 (and
          widens the collapsed-rail reservation to match), while the arbitrary
          descendant utilities restyle the kit's inner surface into a token
          card — bg-card + border + rounded-2xl + the same contact shadow the
          content card gets. The mobile sheet branch ignores these classes, so
          the drawer keeps its full-bleed panel. */}
      <Sidebar
        side={lang === "ar" ? "right" : "left"}
        variant="inset"
        collapsible="icon"
        mobileTitle={t("a11y.mainNav")}
        mobileDescription={t("shellfix.sidebarSheetDesc")}
        className={
          "[&_[data-slot=sidebar-inner]]:rounded-2xl [&_[data-slot=sidebar-inner]]:border [&_[data-slot=sidebar-inner]]:border-border [&_[data-slot=sidebar-inner]]:bg-card [&_[data-slot=sidebar-inner]]:shadow-sm"
        }
      >
        <SidebarHeader>
          {/* Org switcher (sidebar-07 team-switcher slot): the BrandMark tile
              + org/plan text + chevron trigger collapses to the brand mark
              alone on the icon rail, so no separate compact-mark branch is
              needed anymore. */}
          <OrgSwitcher
            memberships={memberships}
            isError={membershipsQ.isError}
            onRetry={() => void membershipsQ.refetch()}
            activeOrg={activeOrg}
            switchingOrg={switchingOrg}
            onSwitch={(m) => void switchOrg(m)}
          />
        </SidebarHeader>

        <SidebarContent>
          <SidebarNav
            items={items}
            view={view}
            onNavigate={navigate}
            unreadEscalations={unreadEscalations}
          />
          {/* Mission Control entry — a labeled, native-looking sidebar item that
              raises the session sheet. Platform-admin ONLY (ISSUE-110 phase 2,
              D27 amendment): the snapshot is Wasil operations data. Deliberately
              OUTSIDE the NAV table: Mission Control is a session panel, not a
              routed View, so the NAV single-source contract and the View
              deep-link gate (D32) stay untouched. Tooltip mirrors the nav's
              physical-side rule (AR rail pops left). */}
          {isPlatformAdmin && (
            <SidebarGroup>
              <SidebarGroupContent>
                <SidebarMenu>
                  <SidebarMenuItem>
                    <SidebarMenuButton
                      onClick={() => setMissionOpen(true)}
                      isActive={missionOpen}
                      aria-haspopup="dialog"
                      aria-expanded={missionOpen}
                      tooltip={{
                        children: t("nav.mission"),
                        side: lang === "ar" ? "left" : "right",
                      }}
                      className="h-11 sm:h-10"
                    >
                      <Radar aria-hidden />
                      <span>{t("nav.mission")}</span>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          )}
        </SidebarContent>

        <SidebarFooter>
          <UsageCard
            usage={usage}
            plan={plan}
            activeRole={activeRole}
            onUpgrade={() => navigate("billing")}
          />
          {/* User menu (sidebar-07 nav-user slot): the avatar + identity row
              anchors the sidebar foot; it collapses to the avatar on the icon
              rail. The topbar keeps the language/theme/bell controls. */}
          <UserMenu />
          {/* Legal links (ISSUE-046.4): the footer pins them to the sidebar
              foot; hidden on the icon rail where text links cannot fit. */}
          <div className="flex items-center gap-2 px-1 text-2xs text-muted-foreground group-data-[collapsible=icon]:hidden">
            <a href="/legal/privacy" className="rounded-sm transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
              {t("landing.footerPrivacy")}
            </a>
            <span aria-hidden="true" className="text-border">
              ·
            </span>
            <a href="/legal/terms" className="rounded-sm transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
              {t("landing.footerTerms")}
            </a>
          </div>
        </SidebarFooter>
        {/* Rail edge toggle (sidebar-07): an invisible hover/click strip on
            the sidebar's outer edge — same toggle as the topbar trigger; the
            kit's labels are English-only, so pass the localized pair. */}
        <SidebarRail aria-label={t("a11y.toggleSidebar")} title={t("a11y.toggleSidebar")} />
      </Sidebar>

      <SidebarInset asChild>
        {/* The kit turns this into the inset content card at md+ (m-2 /
          ms-0 / rounded-xl / shadow-sm via peer-data); overflow-hidden keeps
          the scrollable area's corners clipped to the card radius. On mobile
          it stays a full-bleed column (all card utilities are md-scoped). */}
        <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
          {/* Topbar */}
          <header className="flex h-14 items-center gap-2 border-b px-3 sm:px-4">
            {/* Kit trigger on ALL breakpoints — toggles desktop collapse and
                the mobile drawer (same store flag); aria-label reuses the
                existing a11y key over the kit's hardcoded English sr-only. */}
            <SidebarTrigger
              className="size-10"
              aria-label={t("a11y.toggleSidebar")}
              title={t("a11y.toggleSidebar")}
            />
            <div className="md:hidden">
              <BrandMark size={32} rounded="rounded-lg" />
            </div>

            {/* Mobile page context — while the sidebar is drawer-only (< md,
                the kit's mobile breakpoint) the current view name disappears
                entirely; this restores orientation between the brand mark and
                the trailing controls. */}
            <span
              className="min-w-0 truncate text-sm font-semibold text-muted-foreground md:hidden"
              aria-hidden={false}
            >
              {t(currentLabelKey)}
            </span>

            <div className="flex-1" />

            {/* Topbar controls — one icon-button size (size-10) across the row. */}
            {/* Mission Control topbar entry — platform-admin only (ISSUE-110
                phase 2); labeled where space allows, icon-only on narrow
                mobile; raises the same session flag as the sidebar entry, ⌘K
                palette item and floating pill. */}
            {isPlatformAdmin && (
              <Button
                variant="ghost"
                onClick={() => setMissionOpen(true)}
                aria-haspopup="dialog"
                aria-expanded={missionOpen}
                title={t("nav.mission")}
                className="h-10 gap-2 px-2 text-sm sm:px-3"
              >
                <Radar className="size-4.5" aria-hidden />
                <span className="hidden md:inline">{t("nav.mission")}</span>
                <span className="md:hidden sr-only">{t("nav.mission")}</span>
              </Button>
            )}
            <CommandPaletteTrigger onOpen={() => setPaletteOpen(true)} />
            {/* ISSUE-101 B6 (B6b): the single Languages toggle hid which
                languages exist; a pressed-state group shows both endonyms at
                once. Kit ButtonGroup already renders role="group" and seams
                with logical (s/e) utilities — RTL-safe by construction. */}
            <ButtonGroup aria-label={t("common.language")}>
              <Button
                variant="ghost"
                size="sm"
                aria-pressed={lang === "ar"}
                onClick={() => setLang("ar")}
                className={lang === "ar" ? "bg-accent text-foreground font-medium" : "text-muted-foreground"}
              >
                العربية
              </Button>
              <Button
                variant="ghost"
                size="sm"
                aria-pressed={lang === "en"}
                onClick={() => setLang("en")}
                className={lang === "en" ? "bg-accent text-foreground font-medium" : "text-muted-foreground"}
              >
                English
              </Button>
            </ButtonGroup>
            <Button variant="ghost" size="icon" className="size-11 sm:size-9" onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")} aria-label={t("a11y.toggleTheme")} title={t("a11y.toggleTheme")}>
              {/* CSS-swapped icons render both states server-side — no mounted
                  guard needed, no hydration mismatch, no icon flash. Click uses
                  resolvedTheme so "system" flips correctly too. */}
              <Sun className="size-4.5 dark:hidden" aria-hidden />
              <Moon className="hidden size-4.5 dark:block" aria-hidden />
            </Button>

            <NotificationsBell
              open={notifOpen}
              onOpenChange={setNotifOpen}
              notifications={notifications}
              unreadCount={unreadCount}
              isLoading={notifQ.isLoading}
              isError={notifQ.isError}
              onRetry={() => void notifQ.refetch()}
              onOpenNotification={openNotification}
              onMarkAllRead={markAllNotificationsRead}
              lang={lang}
            />
            {/* UserMenu moved to the sidebar footer (nav-user slot) — the
                topbar row stays one height of icon controls + the palette. */}
          </header>

          {/* Trial/quota banner — one row, highest-severity condition only.
              Dismissal is per-page-load state keyed to the banner kind, so a
              different/new condition still re-surfaces within this page load. */}
          {bannerVisible && banner && (
            <TrialBanner
              banner={banner}
              onDismiss={() => setDismissedBanner(banner.kind)}
              canUpgrade={can(activeRole, "ADMIN")}
            />
          )}

          {/* Content */}
          <main className="scroll-slim flex-1 overflow-y-auto" id="main-scroll" tabIndex={-1}>
            <div className="mx-auto w-full max-w-7xl p-4 sm:p-6">
              <ViewHost view={view} agentId={deepAgentId} conversationId={deepConversationId} />
            </div>
          </main>
        </div>
      </SidebarInset>

      {/* Global ⌘K launcher — portal-rendered by the kit Dialog, so it can sit
          outside the flex row. Mounted once, session-wide. */}
      <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} />

      {/* Mission Control floating widget — session-wide, floats over every
          console view (z-40, below dialogs). Owns the side panel + query.
          Platform-admin ONLY (ISSUE-110 phase 2): the widget polls
          /api/mission, which 403s workspace users — rendering it for them
          would only show a permanent error pill. */}
      {isPlatformAdmin && <MissionWidget />}
      </TooltipProvider>
    </SidebarProvider>
  );
}
