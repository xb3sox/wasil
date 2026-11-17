// Shell navigation config — single source of truth for the sidebar nav, the
// deep-link guard and the org switcher labels (pure data, no React).

import type * as React from "react";
import {
  Bot, BookOpen, BookUser, CalendarDays, BarChart3, CreditCard, Inbox as InboxIcon,
  LayoutDashboard, LifeBuoy, Plug, Settings, ShieldCheck, Users,
} from "lucide-react";
import type { View } from "@/lib/store";
import type { Role } from "@/lib/types";

export interface NavItem {
  view: View;
  icon: React.ComponentType<{ className?: string }>;
  labelKey: string;
  minRole: "VIEWER" | "SUPPORT_AGENT" | "AGENT_MANAGER" | "ADMIN" | "OWNER";
  group: "work" | "intelligence" | "business" | "admin";
  /** Hidden from (and deep-link-blocked for) non-Wasil-staff users. */
  requiresPlatformAdmin?: boolean;
}

export const NAV: NavItem[] = [
  { view: "overview", icon: LayoutDashboard, labelKey: "nav.overview", minRole: "VIEWER", group: "work" },
  { view: "inbox", icon: InboxIcon, labelKey: "nav.inbox", minRole: "SUPPORT_AGENT", group: "work" },
  // Help Center: a first-class, searchable view — visible to every role.
  { view: "help", icon: LifeBuoy, labelKey: "nav.help", minRole: "VIEWER", group: "work" },
  { view: "agents", icon: Bot, labelKey: "nav.agents", minRole: "AGENT_MANAGER", group: "intelligence" },
  { view: "knowledge", icon: BookOpen, labelKey: "nav.knowledge", minRole: "AGENT_MANAGER", group: "intelligence" },
  { view: "leads", icon: Users, labelKey: "nav.leads", minRole: "SUPPORT_AGENT", group: "business" },
  // Contacts directory — the same audience the inbox serves, one row per
  // person (Chatbase parity); sits beside Leads in the business group.
  { view: "contacts", icon: BookUser, labelKey: "nav.contacts", minRole: "SUPPORT_AGENT", group: "business" },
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
export const MIN_ROLE_BY_VIEW: Record<View, NavItem["minRole"]> = (() => {
  const map = {} as Record<View, NavItem["minRole"]>;
  for (const n of NAV) map[n.view] = n.minRole;
  map["agent-detail"] = "AGENT_MANAGER";
  // Account (ISSUE-107): per-user credentials view — the security endpoints
  // are requireUser(), so EVERY role can manage their own password/2FA/sessions.
  // Deliberately not in NAV (not a workspace surface): reached via the user menu.
  map["account"] = "VIEWER";
  return map;
})();

/** Views gated behind Wasil-staff status in addition to the role check. */
export const isPlatformGated = (v: View): boolean =>
  NAV.find((n) => n.view === v)?.requiresPlatformAdmin === true;

export const GROUP_LABEL: Record<NavItem["group"], string> = {
  work: "nav.groupWork",
  intelligence: "nav.groupIntelligence",
  business: "nav.groupBusiness",
  admin: "nav.groupAdmin",
};

export const ROLE_KEY: Record<Role, string> = {
  OWNER: "st.roleOwner",
  ADMIN: "st.roleAdmin",
  AGENT_MANAGER: "st.roleAgentManager",
  SUPPORT_AGENT: "st.roleSupportAgent",
  VIEWER: "st.roleViewer",
};
