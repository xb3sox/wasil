"use client";
import * as React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { cn } from "@/lib/utils";
import { api, errorMessage, setActiveOrgClientId } from "@/lib/api";
import { useApp, can, isView, viewToQuery, type View } from "@/lib/store";
import { pluralAr, useI18n } from "@/lib/i18n";
import { useTheme } from "next-themes";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Avatar, EmptyState, PageSpinner, UsageMeter } from "@/components/shared/ui-bits";
import { ViewErrorBoundary } from "@/components/shared/view-error-boundary";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Progress } from "@/components/ui/progress";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "sonner";
import { BrandMark } from "@/components/shared/brand-mark";
import type { MembershipDTO, NotificationDTO, NotificationType, Role } from "@/lib/types";
import {
  Bot, BookOpen, Check, Inbox as InboxIcon, Users, CalendarDays, BarChart3, Plug, CreditCard,
  Settings, LayoutDashboard, LogOut, Languages, Menu, Moon, Sun, ChevronDown,
  AlertTriangle, Bell, CalendarClock, Info, UserPlus, ShieldCheck, X, LifeBuoy,
} from "lucide-react";
import { AgentsView } from "./agents/agents-view";
import { AgentDetail } from "./agents/agent-detail";
import { KnowledgeView } from "./knowledge/knowledge-view";
import { InboxView } from "./inbox/inbox-view";
import dynamic from "next/dynamic";

// PageSpinner's label is required (A11Y-01) and the dynamic() fallbacks below
// render at module scope — this wrapper is the component that reaches useI18n.
function LocalizedPageSpinner() {
  const { t } = useI18n();
  return <PageSpinner label={t("common.loading")} />;
}

// Chart-heavy / rarely-visited views are split out of the initial bundle —
// recharts alone is ~100KB gzipped and the first paint is the overview, not
// analytics. ssr:false: this shell is a client SPA already mounted on the
// client, and the lazy chunks need window anyway.
// Overview joins the lazy set too (ARCH-03): its hero carries recharts, so
// without the split the very first paint still paid for the chart bundle.
// The admin/business surfaces (leads, appointments, channels, settings) and
// the help center follow the same policy — none of them is the first paint
// and each pulls its own dep weight. Inbox and the agents cluster (view +
// detail) stay eager: inbox is the highest-frequency work surface and agent
// detail opens straight from agent cards on the eager agents view.
const OverviewView = dynamic(() => import("./overview/overview-view").then((m) => m.OverviewView), {
  ssr: false,
  loading: () => <LocalizedPageSpinner />,
});
const AnalyticsView = dynamic(() => import("./analytics/analytics-view").then((m) => m.AnalyticsView), {
  ssr: false,
  loading: () => <LocalizedPageSpinner />,
});
const PlatformView = dynamic(() => import("./platform/platform-view").then((m) => m.PlatformView), {
  ssr: false,
  loading: () => <LocalizedPageSpinner />,
});
const BillingView = dynamic(() => import("./billing/billing-view").then((m) => m.BillingView), {
  ssr: false,
  loading: () => <LocalizedPageSpinner />,
});
const LeadsView = dynamic(() => import("./leads/leads-view").then((m) => m.LeadsView), {
  ssr: false,
  loading: () => <LocalizedPageSpinner />,
});
const AppointmentsView = dynamic(() => import("./appointments/appointments-view").then((m) => m.AppointmentsView), {
  ssr: false,
  loading: () => <LocalizedPageSpinner />,
});
const ChannelsView = dynamic(() => import("./channels/channels-view").then((m) => m.ChannelsView), {
  ssr: false,
  loading: () => <LocalizedPageSpinner />,
});
const SettingsView = dynamic(() => import("./settings/settings-view").then((m) => m.SettingsView), {
  ssr: false,
  loading: () => <LocalizedPageSpinner />,
});
const HelpView = dynamic(() => import("./help/help-view").then((m) => m.HelpView), {
  ssr: false,
  loading: () => <LocalizedPageSpinner />,
});
import { planOf } from "@/lib/plans";
import { fmtNumber, fmtRelative } from "@/lib/format";

interface NavItem {
  view: View;
  icon: React.ComponentType<{ className?: string }>;
  labelKey: string;
  minRole: "VIEWER" | "SUPPORT_AGENT" | "AGENT_MANAGER" | "ADMIN" | "OWNER";
  group: "work" | "intelligence" | "business" | "admin";
  /** Hidden from (and deep-link-blocked for) non-Wasil-staff users. */
  requiresPlatformAdmin?: boolean;
}

const NAV: NavItem[] = [
  { view: "overview", icon: LayoutDashboard, labelKey: "nav.overview", minRole: "VIEWER", group: "work" },
  { view: "inbox", icon: InboxIcon, labelKey: "nav.inbox", minRole: "SUPPORT_AGENT", group: "work" },
  // Help Center: a first-class, searchable view — visible to every role.
  { view: "help", icon: LifeBuoy, labelKey: "nav.help", minRole: "VIEWER", group: "work" },
  { view: "agents", icon: Bot, labelKey: "nav.agents", minRole: "AGENT_MANAGER", group: "intelligence" },
  { view: "knowledge", icon: BookOpen, labelKey: "nav.knowledge", minRole: "AGENT_MANAGER", group: "intelligence" },
  { view: "leads", icon: Users, labelKey: "nav.leads", minRole: "SUPPORT_AGENT", group: "business" },
  { view: "appointments", icon: CalendarDays, labelKey: "nav.appointments", minRole: "SUPPORT_AGENT", group: "business" },
  { view: "analytics", icon: BarChart3, labelKey: "nav.analytics", minRole: "VIEWER", group: "business" },
  { view: "channels", icon: Plug, labelKey: "nav.channels", minRole: "ADMIN", group: "admin" },
  { view: "billing", icon: CreditCard, labelKey: "nav.billing", minRole: "ADMIN", group: "admin" },
  { view: "settings", icon: Settings, labelKey: "nav.settings", minRole: "ADMIN", group: "admin" },
  { view: "platform", icon: ShieldCheck, labelKey: "pl.nav", minRole: "VIEWER", group: "admin", requiresPlatformAdmin: true },
];

/**
 * View → minimum role, derived from the NAV table above — the same map that
 * drives nav filtering also gates URL deep links (?view=…), so a shared or
 * bookmarked link cannot land a lesser role inside a hidden view. agent-detail
 * is not a nav destination (opened from agent cards) — its deep links gate
 * exactly like the agents list.
 */
const MIN_ROLE_BY_VIEW: Record<View, NavItem["minRole"]> = (() => {
  const map = {} as Record<View, NavItem["minRole"]>;
  for (const n of NAV) map[n.view] = n.minRole;
  map["agent-detail"] = "AGENT_MANAGER";
  return map;
})();

/** Views gated behind Wasil-staff status in addition to the role check. */
const isPlatformGated = (v: View): boolean =>
  NAV.find((n) => n.view === v)?.requiresPlatformAdmin === true;

const GROUP_LABEL: Record<NavItem["group"], string> = {
  work: "nav.groupWork",
  intelligence: "nav.groupIntelligence",
  business: "nav.groupBusiness",
  admin: "nav.groupAdmin",
};

const ROLE_KEY: Record<Role, string> = {
  OWNER: "st.roleOwner",
  ADMIN: "st.roleAdmin",
  AGENT_MANAGER: "st.roleAgentManager",
  SUPPORT_AGENT: "st.roleSupportAgent",
  VIEWER: "st.roleViewer",
};

// Notification rows reuse the nav-item icon slot contract — token colors only
// (warning/primary/muted) so both themes stay readable.
const NOTIF_ICON: Record<NotificationType, React.ComponentType<{ className?: string }>> = {
  ESCALATION: AlertTriangle,
  LEAD: UserPlus,
  APPOINTMENT: CalendarClock,
  SYSTEM: Info,
};

const NOTIF_ICON_CLS: Record<NotificationType, string> = {
  ESCALATION: "bg-warning/10 text-warning",
  LEAD: "bg-primary/10 text-primary",
  APPOINTMENT: "bg-secondary text-secondary-foreground",
  SYSTEM: "bg-muted text-muted-foreground",
};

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
  const sidebarOpen = useApp((s) => s.sidebarOpen);
  const deepConversationId = useApp((s) => s.conversationId);
  const deepAgentId = useApp((s) => s.agentId);
  const navigate = useApp((s) => s.navigate);
  const setSidebarOpen = useApp((s) => s.setSidebarOpen);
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
  // Trial/quota banner dismissal — per-page-load (NOT persisted), keyed to the
  // banner kind so a NEW, more severe condition still surfaces after a dismiss.
  const [dismissedBanner, setDismissedBanner] = React.useState<string | null>(null);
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
  const groups: NavItem["group"][] = ["work", "intelligence", "business", "admin"];
  const plan = activeOrg ? planOf(activeOrg.plan) : null;
  const usageRatio = usage.data ? usage.data.usedMessages / Math.max(1, usage.data.limitMessages) : 0;

  // ── Trial/quota banner ───────────────────────────────────────────────────
  // One dismissible row above <main>; highest-severity condition wins:
  // expired trial → trial ending soon (≤14d) → heavy quota use (≥85%).
  // Trial banners gate on trialEndsAt != null (belt & braces with the plan id).
  const trialEndsAt = usage.data?.trialEndsAt ?? null;
  const daysLeft = trialEndsAt ? Math.ceil((new Date(trialEndsAt).getTime() - Date.now()) / 86_400_000) : null;
  type Banner = { kind: string; tone: "destructive" | "warning"; body: string; cta?: boolean; progress?: number };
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

  const sidebar = (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-2.5 px-4 py-4">
        {/* Real platform logo — was a hand-rolled Sparkles chip (ISSUE-048). */}
        <BrandMark size={36} className="shadow-sm" />
        <div className="min-w-0 flex-1">
          {memberships.length > 1 ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  className="group flex min-h-11 w-full min-w-0 items-center justify-between gap-1 rounded-md px-1 py-0.5 text-start transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
                  aria-label={t("a11y.switchOrg")}
                  aria-busy={switchingOrg}
                >
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-bold">{t("brand")}</span>
                    <span className="block truncate text-2xs text-muted-foreground" dir="auto">{activeOrg?.name}</span>
                  </span>
                  {/* Flips on open; direction-neutral chevron reads correctly in RTL too. */}
                  <ChevronDown className="size-3.5 shrink-0 text-muted-foreground transition-transform group-data-[state=open]:rotate-180" aria-hidden />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-56">
                <DropdownMenuLabel>{switchingOrg ? t("org.switching") : t("a11y.switchOrg")}</DropdownMenuLabel>
                <DropdownMenuSeparator />
                {memberships.map((m) => (
                  <DropdownMenuItem key={m.org.id} disabled={switchingOrg} onSelect={() => void switchOrg(m)}>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium" dir="auto">{m.org.name}</span>
                      <Badge variant="secondary" className="mt-0.5 px-1.5 py-0 text-3xs">
                        {t(ROLE_KEY[m.role])}
                      </Badge>
                    </span>
                    {m.org.id === activeOrg?.id ? <Check className="size-4 shrink-0 text-primary" aria-hidden /> : null}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          ) : (
            <>
              <div className="truncate text-sm font-bold">{t("brand")}</div>
              <div className="truncate text-2xs text-muted-foreground" dir="auto">{activeOrg?.name}</div>
            </>
          )}
          {membershipsQ.isError && (
            <button
              type="button"
              onClick={() => void membershipsQ.refetch()}
              className="mt-0.5 flex items-center gap-1 text-2xs font-medium text-destructive hover:underline"
            >
              <AlertTriangle className="size-3 shrink-0" aria-hidden />
              {t("common.retry")}
            </button>
          )}
        </div>
      </div>
      <nav className="scroll-slim flex flex-1 flex-col gap-4 overflow-y-auto px-3 pb-4" aria-label={t("a11y.mainNav")}>
        {groups.map((g) => {
          const gItems = items.filter((i) => i.group === g);
          if (!gItems.length) return null;
          return (
            <div key={g}>
              <div className="px-2 pb-1 text-2xs font-medium text-muted-foreground">{t(GROUP_LABEL[g])}</div>
              <ul className="flex flex-col gap-0.5">
                {gItems.map((item) => {
                  const active = view === item.view || (view === "agent-detail" && item.view === "agents");
                  return (
                    <li key={item.view}>
                      <button
                        onClick={() => navigate(item.view)}
                        aria-current={active ? "page" : undefined}
                        className={cn(
                          // h-11 on mobile (44px hit target), h-10 on desktop;
                          // focus ring matches the rest of the app's buttons.
                          "flex h-11 w-full items-center gap-2.5 rounded-lg px-2.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:h-10",
                          active ? "bg-primary/10 text-primary" : "text-muted-foreground hover:bg-accent hover:text-accent-foreground",
                        )}
                      >
                        <item.icon className="size-4.5 shrink-0" aria-hidden />
                        <span className="truncate">{t(item.labelKey)}</span>
                        {item.view === "inbox" && unreadEscalations > 0 && (
                          <span className="ms-auto flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-warning/10 px-1.5 text-3xs font-semibold leading-none text-warning tabular-nums">
                            {unreadEscalations > 9 ? "9+" : fmtNumber(unreadEscalations, lang)}
                          </span>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </nav>
      {usage.isError ? (
        <div className="mx-3 mb-4 flex items-center justify-between gap-2 rounded-xl border bg-card p-3 text-xs">
          <span className="flex min-w-0 items-center gap-1.5 text-destructive">
            <AlertTriangle className="size-3.5 shrink-0" aria-hidden />
            {t("common.error")}
          </span>
          <button
            type="button"
            onClick={() => void usage.refetch()}
            className="shrink-0 font-medium text-primary hover:underline"
          >
            {t("common.retry")}
          </button>
        </div>
      ) : usage.data && (
        <div className="mx-3 mb-4 rounded-xl border bg-card p-3">
          <div className="mb-1.5 flex items-center justify-between text-xs">
            <span className="font-semibold">{t("usage.messages")}</span>
            {/* Shared UsageMeter format — "used / limit" (Latin digits via fmtNumber). */}
            <span className="tabular-nums text-muted-foreground">
              {t("usage.ofLimit", { used: fmtNumber(usage.data.usedMessages, lang), limit: fmtNumber(usage.data.limitMessages, lang) })}
            </span>
          </div>
          {/* Shared UsageMeter (compact) — was a hand-rolled bare-div mirror. */}
          <UsageMeter
            label={t("usage.messages")}
            used={usage.data.usedMessages}
            limit={usage.data.limitMessages}
            lang={lang}
            compact
            hideCounts
          />
          <div className="mt-1 text-3xs text-muted-foreground">
            {plan && plan.priceSAR > 0
              ? `${lang === "en" ? plan.nameEn : plan.nameAr} · ${fmtNumber(plan.messagesPerMonth, lang)} ${t("common.perMonth")}`
              : t("plan.free")}
          </div>
          {usageRatio > 0.85 && can(activeRole, "ADMIN") && (
            <button
              type="button"
              onClick={() => navigate("billing")}
              className="mt-1.5 text-2xs font-medium text-primary hover:underline"
            >
              {t("usage.upgrade")}
            </button>
          )}
        </div>
      )}
      {/* Legal links — pinned to the sidebar foot via mt-auto (ISSUE-046.4):
          privacy/terms were marketing-only before; the mt-auto keeps the row
          at the bottom whether or not the usage card is rendered, and it
          never overlays content (sidebar is its own flex column). */}
      <div className="mx-3 mb-3 mt-auto flex items-center gap-2 ps-0.5 text-2xs text-muted-foreground">
        <a href="/legal/privacy" className="transition-colors hover:text-foreground">
          {t("landing.footerPrivacy")}
        </a>
        <span aria-hidden="true" className="text-border">
          ·
        </span>
        <a href="/legal/terms" className="transition-colors hover:text-foreground">
          {t("landing.footerTerms")}
        </a>
      </div>
    </div>
  );

  return (
    <div className="flex h-dvh overflow-hidden bg-background">
      {/* Skip link — first focusable element, visible only on focus. */}
      <a
        href="#main-scroll"
        className="sr-only focus:not-sr-only focus:fixed focus:start-2 focus:top-2 focus:z-50 focus:rounded-lg focus:bg-primary focus:px-3 focus:py-2 focus:text-sm focus:font-semibold focus:text-primary-foreground focus:shadow-md"
      >
        {t("a11y.skipToContent")}
      </a>
      {/* Desktop sidebar */}
      <aside className="hidden w-60 shrink-0 border-e bg-sidebar lg:block">{sidebar}</aside>

      {/* Mobile sidebar */}
      <Sheet open={sidebarOpen} onOpenChange={setSidebarOpen}>
        <SheetContent side={lang === "ar" ? "right" : "left"} className="w-72 bg-sidebar p-0">
          <SheetTitle className="sr-only">{t("a11y.mainNav")}</SheetTitle>
          {sidebar}
        </SheetContent>
      </Sheet>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Topbar */}
        <header className="flex h-14 items-center gap-2 border-b bg-card px-3 sm:px-4">
          <button
            className="flex size-10 items-center justify-center rounded-lg hover:bg-accent focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 lg:hidden"
            onClick={() => setSidebarOpen(true)}
            aria-label={t("a11y.toggleSidebar")}
          >
            <Menu className="size-5" aria-hidden />
          </button>
          <div className="lg:hidden">
            <BrandMark size={32} rounded="rounded-lg" />
          </div>

          <div className="flex-1" />

          {/* Topbar controls — one icon-button size (size-10) across the row. */}
          <Button variant="ghost" size="icon" className="size-10" onClick={() => setLang(lang === "ar" ? "en" : "ar")} aria-label={t("a11y.switchLang")} title={t("common.language")}>
            <Languages className="size-4.5" aria-hidden />
          </Button>
          <Button variant="ghost" size="icon" className="size-10" onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")} aria-label={t("a11y.toggleTheme")} title={t("a11y.toggleTheme")}>
            {/* CSS-swapped icons render both states server-side — no mounted
                guard needed, no hydration mismatch, no icon flash. Click uses
                resolvedTheme so "system" flips correctly too. */}
            <Sun className="size-4.5 dark:hidden" aria-hidden />
            <Moon className="hidden size-4.5 dark:block" aria-hidden />
          </Button>

          {/* Notification bell — unread badge sits visually in the icon's end
              corner; -end-* keeps it on the trailing side in RTL and LTR. */}
          <Popover open={notifOpen} onOpenChange={setNotifOpen}>
            <PopoverTrigger asChild>
              <Button variant="ghost" size="icon" className="relative size-10" aria-label={t("notif.a11yBell")} title={t("notif.a11yBell")}>
                <Bell className="size-4.5" aria-hidden />
                {unreadCount > 0 && (
                  <span
                    className="absolute -top-0.5 -end-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-3xs font-semibold leading-none text-destructive-foreground tabular-nums"
                    aria-hidden
                  >
                    {unreadCount > 9 ? "9+" : fmtNumber(unreadCount, lang)}
                  </span>
                )}
              </Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-80 p-0">
              <div className="flex items-center justify-between gap-2 border-b px-3 py-2.5">
                <span className="text-sm font-semibold">{t("notif.title")}</span>
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={() => void markAllNotificationsRead()}
                    className="flex min-h-9 items-center text-xs font-medium text-primary hover:underline"
                  >
                    {t("notif.markAllRead")}
                  </button>
                )}
              </div>
              <div className="scroll-slim max-h-96 overflow-y-auto">
                {notifQ.isLoading ? (
                  <div className="flex flex-col gap-2 p-3">
                    {Array.from({ length: 3 }).map((_, i) => (
                      <Skeleton key={i} className="h-11 w-full rounded-lg" />
                    ))}
                  </div>
                ) : notifQ.isError ? (
                  <div className="flex items-center justify-between gap-2 px-4 py-4 text-sm text-destructive" role="alert">
                    <span className="flex min-w-0 items-center gap-1.5">
                      <AlertTriangle className="size-4 shrink-0" aria-hidden />
                      {t("common.error")}
                    </span>
                    <Button size="sm" variant="outline" onClick={() => void notifQ.refetch()}>
                      {t("common.retry")}
                    </Button>
                  </div>
                ) : !notifications.length ? (
                  <EmptyState compact icon={Bell} title={t("notif.empty")} className="py-6" />
                ) : (
                  <ul>
                    {notifications.map((n) => {
                      const NotifIcon = NOTIF_ICON[n.type];
                      return (
                        <li key={n.id}>
                          <button
                            type="button"
                            onClick={() => void openNotification(n)}
                            className={cn(
                              "flex w-full items-start gap-2.5 px-3 py-2.5 text-start transition-colors hover:bg-accent/50",
                              !n.read && "bg-muted/40",
                            )}
                          >
                            <span className={cn("mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg", NOTIF_ICON_CLS[n.type])}>
                              <NotifIcon className="size-4" aria-hidden />
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className={cn("block truncate text-xs text-foreground", n.read ? "font-medium" : "font-semibold")} dir="auto">
                                {n.title}
                              </span>
                              {n.body ? (
                                <span className="mt-0.5 line-clamp-2 block text-xs text-muted-foreground" dir="auto">{n.body}</span>
                              ) : null}
                              <span className="mt-1 block text-2xs text-muted-foreground">{fmtRelative(n.createdAt, lang)}</span>
                            </span>
                            {!n.read && <span className="mt-1.5 size-2 shrink-0 rounded-full bg-primary" aria-hidden />}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </PopoverContent>
          </Popover>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              {/* Avatar-only trigger (shadcn dashboard-01 user-nav pattern, the
                  ecosystem standard — Google/GitHub/Linear ship a bare avatar,
                  no chevron): the topbar reads as one row of equal size-10
                  circular controls (lang/theme/bell/avatar). Identity lives in
                  the menu header; the named aria-label keeps SR users oriented
                  and the title tooltip covers hover discovery. */}
              <button
                type="button"
                className="flex size-10 items-center justify-center rounded-full transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 data-[state=open]:bg-accent"
                title={user?.name}
                /* Name inside the accessible name: SR users hear whose menu
                   it is even though no name is visible anywhere. */
                aria-label={user?.name ? `${t("a11y.userMenu")} — ${user.name}` : t("a11y.userMenu")}
              >
                <Avatar name={user?.name ?? "?"} />
              </button>
            </DropdownMenuTrigger>
            {/* collisionPadding keeps the 14rem menu off viewport edges on
                small screens (default 0 can touch the border). */}
            <DropdownMenuContent align="end" className="w-56" collisionPadding={8}>
              {/* Redesign (ISSUE-054, user decision): identity + account actions
                  only. Role/staff badges and the active-org row duplicated info
                  already surfaced in the sidebar org-switcher chip and
                  Settings → Members, so the menu stays minimal. */}
              <DropdownMenuLabel className="py-2">
                {/* Identity row: larger avatar mirrors the trigger and anchors
                    the menu; name/email stack to its end. */}
                <div className="flex items-center gap-2.5">
                  <Avatar name={user?.name ?? "?"} size={40} />
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold">{user?.name}</div>
                    {/* Inline span (not a dir="ltr" block): an LTR block inside
                        the RTL menu resolves its own text-align:start to the LEFT
                        edge, so the email sat on the opposite side from the name.
                        As inline content it keeps LTR glyph order while aligning
                        to the menu's start edge like every other line here. */}
                    <div className="truncate text-xs font-normal text-muted-foreground">
                      <span dir="ltr">{user?.email}</span>
                    </div>
                  </div>
                </div>
              </DropdownMenuLabel>
              {/* Account actions only: app navigation (Help, Settings) lives in
                  the sidebar — duplicating links here desyncs the two surfaces. */}
              {/* Destructive actions always sit below a separator. */}
              <DropdownMenuSeparator />
              <DropdownMenuItem
                variant="destructive"
                /* onSelect: Radix's menu-selection API — fires for pointer AND
                   keyboard, and coordinates menu-close timing. (Radix also
                   click()s items on Enter/Space, but onSelect is the intended
                   contract.) */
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
                <LogOut className="size-4" aria-hidden />
                {t("auth.signOut")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </header>

        {/* Trial/quota banner — one row, highest-severity condition only.
            Dismissal is per-page-load state keyed to the banner kind, so a
            different/new condition still re-surfaces within this page load. */}
        {bannerVisible && banner && (
          <div
            role={banner.tone === "destructive" ? "alert" : "status"}
            className={cn(
              "flex flex-wrap items-center gap-x-3 gap-y-2 border-b px-4 py-2.5 text-sm sm:px-6",
              banner.tone === "destructive"
                ? "border-destructive/30 bg-destructive/10 text-destructive"
                : "border-warning/30 bg-warning/10 text-warning",
            )}
          >
            <AlertTriangle className="size-4 shrink-0" aria-hidden />
            <span className="min-w-0 flex-1 font-medium" dir="auto">
              {banner.body}
            </span>
            {banner.kind === "quota" && (
              <Progress
                aria-hidden
                value={banner.progress ?? 0}
                indicatorClassName="bg-warning"
                className="hidden h-1.5 w-28 shrink-0 bg-warning/25 sm:block"
              />
            )}
            {banner.cta && can(activeRole, "ADMIN") && (
              <Button
                size="sm"
                variant={banner.tone === "destructive" ? "destructive" : "outline"}
                onClick={() => navigate("billing")}
              >
                {t("usage.upgrade")}
              </Button>
            )}
            <button
              type="button"
              onClick={() => setDismissedBanner(banner.kind)}
              aria-label={t("common.close")}
              className="-me-1 flex size-9 shrink-0 items-center justify-center rounded-md transition-colors hover:bg-accent"
            >
              <X className="size-4" aria-hidden />
            </button>
          </div>
        )}

        {/* Content */}
        <main className="scroll-slim flex-1 overflow-y-auto" id="main-scroll" tabIndex={-1}>
          <div className="mx-auto w-full max-w-7xl p-4 sm:p-6">
            {/* Per-view render-crash boundary (ISSUE-037): a crash inside any
                single view shows the in-shell fallback — sidebar/nav stay
                alive — and the key resets it on navigation (incl. context ids
                so two agents/conversations inside one view never share state). */}
            <ViewErrorBoundary key={`${view}:${deepAgentId ?? ""}:${deepConversationId ?? ""}`} view={view}>
              {view === "overview" && <OverviewView />}
              {view === "agents" && <AgentsView />}
              {view === "agent-detail" && <AgentDetail />}
              {view === "knowledge" && <KnowledgeView />}
              {/* key: a Back/Forward into inbox with a different ?conv remounts
                  the view so its deep-link consume runs exactly like a fresh
                  cross-view navigation. */}
              {view === "inbox" && <InboxView key={deepConversationId ?? "inbox"} />}
              {view === "leads" && <LeadsView />}
              {view === "appointments" && <AppointmentsView />}
              {view === "analytics" && <AnalyticsView />}
              {view === "channels" && <ChannelsView />}
              {view === "billing" && <BillingView />}
              {view === "settings" && <SettingsView />}
              {view === "platform" && <PlatformView />}
              {view === "help" && <HelpView />}
            </ViewErrorBoundary>
          </div>
        </main>
      </div>
    </div>
  );
}
