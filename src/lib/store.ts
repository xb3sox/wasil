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
  | "appointments"
  | "analytics"
  | "channels"
  | "billing"
  | "settings";

interface AppState {
  user: AuthUser | null;
  activeOrg: OrgDTO | null;
  activeRole: Role | null;
  view: View;
  agentId: string | null;
  conversationId: string | null;
  leadFocusId: string | null;
  sidebarOpen: boolean;
  orgSelectorOpen: boolean;
  setUser: (u: AuthUser | null) => void;
  setActiveOrg: (org: OrgDTO | null, role: Role | null) => void;
  navigate: (view: View, opts?: { agentId?: string; conversationId?: string }) => void;
  setSidebarOpen: (open: boolean) => void;
  setOrgSelectorOpen: (open: boolean) => void;
}

export const useApp = create<AppState>((set) => ({
  user: null,
  activeOrg: null,
  activeRole: null,
  view: "overview",
  agentId: null,
  conversationId: null,
  leadFocusId: null,
  sidebarOpen: false,
  orgSelectorOpen: false,
  setUser: (user) => set({ user }),
  setActiveOrg: (activeOrg, activeRole) => set({ activeOrg, activeRole }),
  navigate: (view, opts) =>
    set({ view, agentId: opts?.agentId ?? (view === "agent-detail" ? useApp.getState().agentId : null), conversationId: opts?.conversationId ?? null, sidebarOpen: false }),
  setSidebarOpen: (sidebarOpen) => set({ sidebarOpen }),
  setOrgSelectorOpen: (orgSelectorOpen) => set({ orgSelectorOpen }),
}));

/** Permission helpers shared by all modules. */
export function can(role: string | null | undefined, min: "VIEWER" | "SUPPORT_AGENT" | "AGENT_MANAGER" | "ADMIN" | "OWNER"): boolean {
  const level: Record<string, number> = { VIEWER: 1, SUPPORT_AGENT: 2, AGENT_MANAGER: 3, ADMIN: 4, OWNER: 5 };
  return (level[role ?? ""] ?? 0) >= level[min];
}
