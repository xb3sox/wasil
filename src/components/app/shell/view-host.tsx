"use client";
// Lazy view host — the dynamic() chunk boundaries, localized loading
// fallbacks and the per-view error boundary + view switch. Chunk policy is
// unchanged: eager inbox/agents cluster, lazy everything else.

import dynamic from "next/dynamic";
import { PageSpinner } from "@/components/shared/ui-bits";
import { ViewErrorBoundary } from "@/components/shared/view-error-boundary";
import { useI18n } from "@/lib/i18n";
import type { View } from "@/lib/store";
import { AgentsView } from "../agents/agents-view";
import { AgentDetail } from "../agents/agent-detail";
import { KnowledgeView } from "../knowledge/knowledge-view";
import { InboxView } from "../inbox/inbox-view";
// Onboarding checklist (Task 1-f, Wave P23) — mounted only on the overview,
// full-width above the view itself so it never disturbs the view's own grid.
// Light and eagerly imported on purpose: no charts, ~5KB with icons.
import { OnboardingChecklist } from "../onboarding/onboarding-checklist";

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
// detail opens straight from agent cards on the eager agents view. The
// onboarding checklist stays a static import (see top) — tiny, and the first
// paint of a fresh workspace should not wait for a lazy chunk to show it.
const OverviewView = dynamic(() => import("../overview/overview-view").then((m) => m.OverviewView), {
  ssr: false,
  loading: () => <LocalizedPageSpinner />,
});
const AnalyticsView = dynamic(() => import("../analytics/analytics-view").then((m) => m.AnalyticsView), {
  ssr: false,
  loading: () => <LocalizedPageSpinner />,
});
const PlatformView = dynamic(() => import("../platform/platform-view").then((m) => m.PlatformView), {
  ssr: false,
  loading: () => <LocalizedPageSpinner />,
});
const BillingView = dynamic(() => import("../billing/billing-view").then((m) => m.BillingView), {
  ssr: false,
  loading: () => <LocalizedPageSpinner />,
});
const LeadsView = dynamic(() => import("../leads/leads-view").then((m) => m.LeadsView), {
  ssr: false,
  loading: () => <LocalizedPageSpinner />,
});
const ContactsView = dynamic(() => import("../contacts/contacts-view").then((m) => m.ContactsView), {
  ssr: false,
  loading: () => <LocalizedPageSpinner />,
});
const AppointmentsView = dynamic(() => import("../appointments/appointments-view").then((m) => m.AppointmentsView), {
  ssr: false,
  loading: () => <LocalizedPageSpinner />,
});
const ChannelsView = dynamic(() => import("../channels/channels-view").then((m) => m.ChannelsView), {
  ssr: false,
  loading: () => <LocalizedPageSpinner />,
});
const SettingsView = dynamic(() => import("../settings/settings-view").then((m) => m.SettingsView), {
  ssr: false,
  loading: () => <LocalizedPageSpinner />,
});
const AccountView = dynamic(() => import("../settings/account-view").then((m) => m.AccountView), {
  ssr: false,
  loading: () => <LocalizedPageSpinner />,
});
const HelpView = dynamic(() => import("../help/help-view").then((m) => m.HelpView), {
  ssr: false,
  loading: () => <LocalizedPageSpinner />,
});

export function ViewHost({
  view,
  agentId,
  conversationId,
}: {
  view: View;
  agentId: string | null;
  conversationId: string | null;
}) {
  return (
    // Per-view render-crash boundary (ISSUE-037): a crash inside any
    // single view shows the in-shell fallback — sidebar/nav stay
    // alive — and the key resets it on navigation (incl. context ids
    // so two agents/conversations inside one view never share state).
    <ViewErrorBoundary key={`${view}:${agentId ?? ""}:${conversationId ?? ""}`} view={view}>
      {/* Keyed enter transition (single choke point for every view): the
          boundary's key already changes per view/context, so this wrapper
          re-mounts with it and plays one quiet fade/slide. Layout-neutral
          (block div, views own their padding) and reduced-motion-safe — the
          global prefers-reduced-motion blanket zeroes the animation. */}
      <div key={`${view}:${agentId ?? ""}:${conversationId ?? ""}`} className="animate-in fade-in slide-in-from-bottom-2 duration-200">
        {/* Post-login onboarding checklist (Task 1-f) — the dismissable
            progress card derived from /api/onboarding. Owns its spacing
            (mb-6) so the overview's gap-6 rhythm is preserved; renders null
            for frontline roles, dismissed orgs and acknowledged-complete. */}
        {view === "overview" && <OnboardingChecklist />}
        {view === "overview" && <OverviewView />}
        {view === "agents" && <AgentsView />}
        {view === "agent-detail" && <AgentDetail />}
        {view === "knowledge" && <KnowledgeView />}
        {/* key: a Back/Forward into inbox with a different ?conv remounts
            the view so its deep-link consume runs exactly like a fresh
            cross-view navigation. */}
        {view === "inbox" && <InboxView key={conversationId ?? "inbox"} />}
        {view === "leads" && <LeadsView />}
        {view === "contacts" && <ContactsView />}
        {view === "appointments" && <AppointmentsView />}
        {view === "analytics" && <AnalyticsView />}
        {view === "channels" && <ChannelsView />}
        {view === "billing" && <BillingView />}
        {view === "settings" && <SettingsView />}
        {view === "account" && <AccountView />}
        {view === "platform" && <PlatformView />}
        {view === "help" && <HelpView />}
      </div>
    </ViewErrorBoundary>
  );
}
