"use client";
import { create } from "zustand";
import type { AuthUser, OrgDTO, Role } from "./types";

export type View =
  | "overview"
  | "agents"
  | "agent-detail"
  | "knowledge"
  | "inbox"
  | "leads"
  | "contacts"
  | "appointments"
  | "analytics"
  | "channels"
  | "billing"
  | "settings"
  | "platform"
  | "help"
  | "account";

const VIEWS: View[] = [
  "overview",
  "agents",
  "agent-detail",
  "knowledge",
  "inbox",
  "leads",
  "contacts",
  "appointments",
  "analytics",
  "channels",
  "billing",
  "settings",
  "platform",
  "help",
  "account",
];

export function isView(v: string | null | undefined): v is View {
  return !!v && (VIEWS as string[]).includes(v);
}

/**
 * UI language for pre-React contexts — the cookie-first reader shared by the
 * navigate() confirm (outside the i18n provider) and api.ts error copy
 * (ARCH-04: ONE reader; the cookie is the SSR source of truth, localStorage
 * is never consulted here).
 */
export function readUiLang(): "ar" | "en" {
  try {
    const m = /(?:^|;\s*)wasil_lang=(ar|en)/.exec(document.cookie);
    if (m) return m[1] as "ar" | "en";
  } catch {
    /* non-browser */
  }
  return "ar";
}

/**
 * Query-string mirror of the dashboard view: `?view=inbox&conv=cuid…`.
 * Gives every dashboard view a refreshable, shareable URL — previously a
 * refresh (or a browser Back) always dumped the user back on Overview.
 */
export function viewToQuery(view: View, agentId?: string | null, conversationId?: string | null): string {
  const sp = new URLSearchParams();
  sp.set("view", view);
  if (view === "agent-detail" && agentId) sp.set("agent", agentId);
  if (view === "inbox" && conversationId) sp.set("conv", conversationId);
  return `?${sp.toString()}`;
}

interface AppState {
  user: AuthUser | null;
  activeOrg: OrgDTO | null;
  activeRole: Role | null;
  view: View;
  agentId: string | null;
  conversationId: string | null;
  // Onboarding deep-links (ISSUE-110 phase 5): the target tab inside
  // agent-detail ("knowledge" | "playground" | "channels" | …). Consumed at
  // AgentDetail mount — applyNavigation clears it whenever it is not passed,
  // exactly like conversationId, so it never leaks into a later visit.
  agentTab: string | null;
  // Sidebar kit state — desktop expansion and the mobile drawer are separate
  // states by design: navigating must always close the drawer (mobile) but
  // must never collapse an expanded desktop rail, and the desktop rail boots
  // expanded while the drawer boots closed. The Sidebar kit's controlled
  // open/onOpenChange (desktop) and openMobile/onOpenChangeMobile (drawer)
  // pairs map 1:1 onto these two flags.
  sidebarOpen: boolean;
  sidebarMobileOpen: boolean;
  orgSelectorOpen: boolean;
  // Workspace settings form reports unsaved edits; navigate() asks before
  // discarding them (view switches unmount views, silently dropping input).
  settingsDirty: boolean;
  // Same contract for agent-detail's four dirty tab forms — without it a
  // sidebar navigation silently discards the draft the tab guard protects.
  agentDirty: boolean;
  // ⌘K palette requests the create-agent wizard: the flag crosses the view
  // boundary (palette lives in app-shell, the wizard's local state in
  // agents-view), so agents-view consumes + clears it on mount/update.
  agentWizardOpen: boolean;
  // Mission Control panel open-state is SESSION-level (ISSUE-105): the ⌘K
  // palette must be able to raise the panel that the floating widget owns,
  // so the state crosses the same view boundary the wizard flag does.
  missionOpen: boolean;
  setUser: (u: AuthUser | null) => void;
  setActiveOrg: (org: OrgDTO | null, role: Role | null) => void;
  navigate: (view: View, opts?: { agentId?: string; conversationId?: string; agentTab?: string }) => void;
  /** Raw state transition — no dirty check, no history push (popstate/boot restore). */
  applyNavigation: (view: View, opts?: { agentId?: string; conversationId?: string; agentTab?: string }) => void;
  setSettingsDirty: (dirty: boolean) => void;
  setAgentDirty: (dirty: boolean) => void;
  setSidebarOpen: (open: boolean) => void;
  setSidebarMobileOpen: (open: boolean) => void;
  setOrgSelectorOpen: (open: boolean) => void;
  setAgentWizardOpen: (open: boolean) => void;
  setMissionOpen: (open: boolean) => void;
}

export const useApp = create<AppState>((set, get) => ({
  user: null,
  activeOrg: null,
  activeRole: null,
  view: "overview",
  agentId: null,
  conversationId: null,
  agentTab: null,
  sidebarOpen: true,
  sidebarMobileOpen: false,
  orgSelectorOpen: false,
  settingsDirty: false,
  agentDirty: false,
  agentWizardOpen: false,
  missionOpen: false,
  setUser: (user) => set({ user }),
  setActiveOrg: (activeOrg, activeRole) => set({ activeOrg, activeRole }),
  applyNavigation: (view, opts) =>
    set({
      view,
      agentId: opts?.agentId ?? (view === "agent-detail" ? get().agentId : null),
      conversationId: opts?.conversationId ?? null,
      agentTab: opts?.agentTab ?? null,
      sidebarMobileOpen: false,
    }),
  navigate: (view, opts) => {
    const s = get();
    // Re-activating the current view without a target (nav item re-click):
    // keep view state — selected conversation, open tabs — and just close the
    // mobile sidebar. (Also prevents the keyed InboxView from remounting.)
    if (view === s.view && opts?.agentId === undefined && opts?.conversationId === undefined) {
      set({ sidebarMobileOpen: false });
      return;
    }
    // Unsaved-changes guard — only for signed-in in-app navigations that leave
    // settings or an agent detail view (logout/org-switch clear the user first,
    // so they pass through).
    const leavingDirtySettings = s.view === "settings" && view !== "settings" && s.settingsDirty;
    const leavingDirtyAgent = s.view === "agent-detail" && view !== "agent-detail" && s.agentDirty;
    if (
      (leavingDirtySettings || leavingDirtyAgent) &&
      s.user &&
      s.activeOrg &&
      typeof window !== "undefined" &&
      // Single-language message — the previous mixed AR+EN string leaked the
      // other language into whichever UI was active.
      !window.confirm(
        readUiLang() === "ar"
          ? "لديك تغييرات غير محفوظة — المغادرة دون حفظ؟"
          : "You have unsaved changes — leave without saving?",
      )
    ) {
      return; // aborted — stay on the current view
    }
    const agentId = opts?.agentId ?? (view === "agent-detail" ? s.agentId : null);
    const conversationId = opts?.conversationId ?? null;
    const agentTab = opts?.agentTab ?? null;
    set({ view, agentId, conversationId, agentTab, sidebarMobileOpen: false });
    // History mirror — only for real in-app navigations. pushState (not
    // replace) so browser Back walks back through dashboard views; the URL
    // comparison keeps popstate-driven navigations from double-pushing.
    if (typeof window !== "undefined" && s.user && s.activeOrg) {
      const url = viewToQuery(view, agentId, conversationId);
      if (window.location.search !== url) {
        try {
          window.history.pushState({ wasilView: true }, "", url);
        } catch {
          /* opaque origin — navigation still works, only the mirror is lost */
        }
      }
    }
  },
  setSettingsDirty: (settingsDirty) => set({ settingsDirty }),
  setAgentDirty: (agentDirty) => set({ agentDirty }),
  setSidebarOpen: (sidebarOpen) => set({ sidebarOpen }),
  setSidebarMobileOpen: (sidebarMobileOpen) => set({ sidebarMobileOpen }),
  setOrgSelectorOpen: (orgSelectorOpen) => set({ orgSelectorOpen }),
  setAgentWizardOpen: (agentWizardOpen) => set({ agentWizardOpen }),
  setMissionOpen: (missionOpen) => set({ missionOpen }),
}));

/** Permission helpers shared by all modules. */
export function can(role: string | null | undefined, min: "VIEWER" | "SUPPORT_AGENT" | "AGENT_MANAGER" | "ADMIN" | "OWNER"): boolean {
  const level: Record<string, number> = { VIEWER: 1, SUPPORT_AGENT: 2, AGENT_MANAGER: 3, ADMIN: 4, OWNER: 5 };
  return (level[role ?? ""] ?? 0) >= level[min];
}
