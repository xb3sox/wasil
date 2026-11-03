"use client";
import * as React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { cn } from "@/lib/utils";
import { api, errorMessage, setActiveOrgClientId } from "@/lib/api";
import { useApp, can, isView, type View } from "@/lib/store";
import { useI18n } from "@/lib/i18n";
import { useTheme } from "next-themes";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Avatar } from "@/components/shared/ui-bits";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { useToast } from "@/hooks/use-toast";
import type { MembershipDTO, Role } from "@/lib/types";
import {
  Bot, BookOpen, Check, Inbox as InboxIcon, Users, CalendarDays, BarChart3, Plug, CreditCard,
  Settings, LayoutDashboard, LogOut, Languages, Menu, Moon, Sun, ChevronDown, Building2, Sparkles,
} from "lucide-react";
import { OverviewView } from "./overview/overview-view";
import { AgentsView } from "./agents/agents-view";
import { AgentDetail } from "./agents/agent-detail";
import { KnowledgeView } from "./knowledge/knowledge-view";
import { InboxView } from "./inbox/inbox-view";
import { LeadsView } from "./leads/leads-view";
import { AppointmentsView } from "./appointments/appointments-view";
import { AnalyticsView } from "./analytics/analytics-view";
import { ChannelsView } from "./channels/channels-view";
import { BillingView } from "./billing/billing-view";
import { SettingsView } from "./settings/settings-view";
import { planOf } from "@/lib/plans";
import { fmtNumber } from "@/lib/format";

interface NavItem {
  view: View;
  icon: React.ComponentType<{ className?: string }>;
  labelKey: string;
  minRole: "VIEWER" | "SUPPORT_AGENT" | "AGENT_MANAGER" | "ADMIN" | "OWNER";
  group: "work" | "intelligence" | "business" | "admin";
}

const NAV: NavItem[] = [
  { view: "overview", icon: LayoutDashboard, labelKey: "nav.overview", minRole: "VIEWER", group: "work" },
  { view: "inbox", icon: InboxIcon, labelKey: "nav.inbox", minRole: "SUPPORT_AGENT", group: "work" },
  { view: "agents", icon: Bot, labelKey: "nav.agents", minRole: "AGENT_MANAGER", group: "intelligence" },
  { view: "knowledge", icon: BookOpen, labelKey: "nav.knowledge", minRole: "AGENT_MANAGER", group: "intelligence" },
  { view: "leads", icon: Users, labelKey: "nav.leads", minRole: "SUPPORT_AGENT", group: "business" },
  { view: "appointments", icon: CalendarDays, labelKey: "nav.appointments", minRole: "SUPPORT_AGENT", group: "business" },
  { view: "analytics", icon: BarChart3, labelKey: "nav.analytics", minRole: "VIEWER", group: "business" },
  { view: "channels", icon: Plug, labelKey: "nav.channels", minRole: "ADMIN", group: "admin" },
  { view: "billing", icon: CreditCard, labelKey: "nav.billing", minRole: "ADMIN", group: "admin" },
  { view: "settings", icon: Settings, labelKey: "nav.settings", minRole: "ADMIN", group: "admin" },
];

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

export function AppShell() {
  const { t, lang, setLang } = useI18n();
  const { theme, setTheme } = useTheme();
  // Selector form: the shell re-rendered on EVERY store change (sidebar,
  // nav, org-selector flag…), re-rendering the entire mounted view tree.
  // Actions are stable create-time references — safe to select directly.
  const view = useApp((s) => s.view);
  const user = useApp((s) => s.user);
  const activeOrg = useApp((s) => s.activeOrg);
  const activeRole = useApp((s) => s.activeRole);
  const sidebarOpen = useApp((s) => s.sidebarOpen);
  const deepConversationId = useApp((s) => s.conversationId);
  const navigate = useApp((s) => s.navigate);
  const setSidebarOpen = useApp((s) => s.setSidebarOpen);
  const setActiveOrg = useApp((s) => s.setActiveOrg);
  const qc = useQueryClient();
  const { toast } = useToast();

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
      const agentId = sp.get("agent");
      const conversationId = sp.get("conv");
      if (s.view === v && s.agentId === (agentId ?? null) && s.conversationId === (conversationId ?? null)) return;
      s.applyNavigation(v, { agentId: agentId ?? undefined, conversationId: conversationId ?? undefined });
    };
    applyFromLocation();
    window.addEventListener("popstate", applyFromLocation);
    return () => window.removeEventListener("popstate", applyFromLocation);
  }, []);

  const switchOrg = async (m: MembershipDTO) => {
    if (m.org.id === activeOrg?.id) return;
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
      toast({ title: t("org.switched", { name: m.org.name }) });
    } catch (err) {
      // On failure nothing is reverted — the current org stays active.
      toast({ title: t("org.switchFailed"), description: errorMessage(err), variant: "destructive" });
    }
  };

  const items = NAV.filter((n) => can(activeRole, n.minRole));
  const groups: NavItem["group"][] = ["work", "intelligence", "business", "admin"];
  const plan = activeOrg ? planOf(activeOrg.plan) : null;
  const usageRatio = usage.data ? usage.data.usedMessages / Math.max(1, usage.data.limitMessages) : 0;

  const sidebar = (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-2.5 px-4 py-4">
        <span className="flex size-9 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm">
          <Sparkles className="size-4.5" />
        </span>
        <div className="min-w-0 flex-1">
          {memberships.length > 1 ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  className="flex w-full min-w-0 items-center justify-between gap-1 rounded-md px-1 py-0.5 text-start transition-colors hover:bg-accent"
                  aria-label={t("a11y.switchOrg")}
                >
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-bold">{t("brand")}</span>
                    <span className="block truncate text-[11px] text-muted-foreground">{activeOrg?.name}</span>
                  </span>
                  <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-56">
                <DropdownMenuLabel>{t("a11y.switchOrg")}</DropdownMenuLabel>
                <DropdownMenuSeparator />
                {memberships.map((m) => (
                  <DropdownMenuItem key={m.org.id} onSelect={() => void switchOrg(m)}>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{m.org.name}</span>
                      <Badge variant="secondary" className="mt-0.5 px-1.5 py-0 text-[10px]">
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
              <div className="truncate text-[11px] text-muted-foreground">{activeOrg?.name}</div>
            </>
          )}
        </div>
      </div>
      <nav className="scroll-slim flex-1 space-y-4 overflow-y-auto px-3 pb-4" aria-label={t("a11y.mainNav")}>
        {groups.map((g) => {
          const gItems = items.filter((i) => i.group === g);
          if (!gItems.length) return null;
          return (
            <div key={g}>
              <div className="px-2 pb-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground/70">{t(GROUP_LABEL[g])}</div>
              <ul className="space-y-0.5">
                {gItems.map((item) => {
                  const active = view === item.view || (view === "agent-detail" && item.view === "agents");
                  return (
                    <li key={item.view}>
                      <button
                        onClick={() => navigate(item.view)}
                        aria-current={active ? "page" : undefined}
                        className={cn(
                          "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2.5 text-[13px] font-medium transition-colors",
                          active ? "bg-primary/10 text-primary" : "text-muted-foreground hover:bg-accent hover:text-accent-foreground",
                        )}
                      >
                        <item.icon className="size-4.5 shrink-0" />
                        <span className="truncate">{t(item.labelKey)}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </nav>
      {usage.data && (
        <div className="mx-3 mb-4 rounded-xl border bg-card p-3">
          <div className="mb-1.5 flex items-center justify-between text-xs">
            <span className="font-semibold">{t("usage.messages")}</span>
            <span className="tabular-nums text-muted-foreground">{fmtNumber(usage.data.usedMessages, lang)}</span>
          </div>
          {/* Mirror the shared UsageMeter semantics (ui-bits) — a bare div
              gives screen readers nothing. */}
          <div
            className="h-1.5 overflow-hidden rounded-full bg-muted"
            role="progressbar"
            aria-label={t("usage.messages")}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(Math.min(100, usageRatio * 100))}
          >
            <div
              className={cn("h-full rounded-full", usageRatio > 0.85 ? "bg-destructive" : "bg-primary")}
              style={{ width: `${Math.min(100, usageRatio * 100)}%` }}
            />
          </div>
          <div className="mt-1 text-[10px] text-muted-foreground">
            {plan && plan.priceSAR > 0
              ? `${lang === "en" ? plan.nameEn : plan.nameAr} · ${fmtNumber(plan.messagesPerMonth, lang)} ${t("common.perMonth")}`
              : t("plan.free")}
          </div>
          {usageRatio > 0.85 && can(activeRole, "ADMIN") && (
            <button
              type="button"
              onClick={() => navigate("billing")}
              className="mt-1.5 text-[11px] font-medium text-primary hover:underline"
            >
              {t("usage.upgrade")}
            </button>
          )}
        </div>
      )}
    </div>
  );

  return (
    <div className="flex h-dvh overflow-hidden bg-background">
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
            className="flex size-9 items-center justify-center rounded-lg hover:bg-accent lg:hidden"
            onClick={() => setSidebarOpen(true)}
            aria-label={t("a11y.toggleSidebar")}
          >
            <Menu className="size-5" />
          </button>
          <div className="lg:hidden">
            <span className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <Sparkles className="size-4" />
            </span>
          </div>

          <div className="flex-1" />

          <Button variant="ghost" size="icon" onClick={() => setLang(lang === "ar" ? "en" : "ar")} aria-label={t("a11y.switchLang")} title={t("common.language")}>
            <Languages className="size-4.5" />
            <span className="sr-only">{t("a11y.switchLang")}</span>
          </Button>
          <Button variant="ghost" size="icon" onClick={() => setTheme(theme === "dark" ? "light" : "dark")} aria-label={t("a11y.toggleTheme")}>
            <Sun className="size-4.5 dark:hidden" />
            <Moon className="hidden size-4.5 dark:block" />
            <span className="sr-only">{t("a11y.toggleTheme")}</span>
          </Button>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button className="flex items-center gap-2 rounded-full p-1 ps-2 transition-colors hover:bg-accent" aria-label={t("a11y.userMenu")}>
                <span className="hidden text-sm sm:block">{user?.name}</span>
                <Avatar name={user?.name ?? "?"} />
                <ChevronDown className="size-3.5 text-muted-foreground" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuLabel>
                <div className="text-sm font-semibold">{user?.name}</div>
                <div className="truncate text-xs font-normal text-muted-foreground" dir="ltr">{user?.email}</div>
                {activeOrg && (
                  <div className="mt-1.5 flex items-center gap-1 text-xs text-muted-foreground">
                    <Building2 className="size-3" />
                    {activeOrg.name}
                  </div>
                )}
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onClick={async () => {
                  try {
                    await api.auth.logout();
                  } catch (err) {
                    toast({ title: t("common.error"), description: errorMessage(err), variant: "destructive" });
                  } finally {
                    // Always clear local state — never keep the previous
                    // account's cached data (agents, usage, …) around.
                    qc.clear();
                    qc.setQueryData(["me"], { user: null, memberships: [], activeOrgId: null });
                    setActiveOrgClientId(null);
                    useApp.getState().setUser(null);
                    useApp.getState().setActiveOrg(null, null);
                    useApp.getState().navigate("overview");
                  }
                }}
              >
                <LogOut className="size-4" />
                {t("auth.signOut")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </header>

        {/* Content */}
        <main className="scroll-slim flex-1 overflow-y-auto" id="main-scroll">
          <div className="mx-auto w-full max-w-7xl p-4 sm:p-6">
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
          </div>
        </main>
      </div>
    </div>
  );
}
