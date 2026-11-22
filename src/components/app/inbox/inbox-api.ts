"use client";
// P23 Task 1-c — local typed client for the inbox-only endpoints added by this
// task (queue-counts, assign-member). src/lib/api.ts is owned by the
// coordinator, so this module mirrors its transport contract exactly (JSON
// content-type + x-active-org header, ApiError on non-2xx) instead of editing
// it. A 401 here simply surfaces as a query error — every other inbox poll
// hits api.ts endpoints that DO trigger the global unauthorized reset, so a
// dead session still converges app-wide.

import { ApiError, getActiveOrgClientId } from "@/lib/api";
import type { ConversationDTO } from "@/lib/types";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const headers: Record<string, string> = { "content-type": "application/json" };
  const org = getActiveOrgClientId();
  if (org) headers["x-active-org"] = org;
  const res = await fetch(path, { ...init, headers: { ...headers, ...(init?.headers ?? {}) } });
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    /* empty */
  }
  if (!res.ok) {
    const b = body as { code?: string; message?: string; details?: unknown } | null;
    throw new ApiError(b?.code ?? "INTERNAL", b?.message ?? res.statusText, res.status, b?.details);
  }
  return body as T;
}

/** Queue segment counts (Mine / Unassigned / All) under the current filter
 *  scope — mirrors the list route's filter params minus assignment. */
export interface QueueCounts {
  mine: number;
  unassigned: number;
  all: number;
}

export const inboxApi = {
  queueCounts: (params?: {
    status?: string;
    channel?: string;
    q?: string;
    priority?: string;
    labelId?: string;
  }) => {
    const sp = new URLSearchParams();
    if (params?.status) sp.set("status", params.status);
    if (params?.channel) sp.set("channel", params.channel);
    if (params?.q) sp.set("q", params.q);
    if (params?.priority) sp.set("priority", params.priority);
    if (params?.labelId) sp.set("labelId", params.labelId);
    const qs = sp.toString();
    return request<QueueCounts>(`/api/conversations/queue-counts${qs ? `?${qs}` : ""}`);
  },
  /** Chatwoot-style assignment: flips assignedUserId and emits the SYSTEM
   *  activity row (null = unassign). Returns the fresh conversation DTO. */
  assignMember: (id: string, assignedUserId: string | null) =>
    request<ConversationDTO>(`/api/conversations/${id}/assign-member`, {
      method: "POST",
      body: JSON.stringify({ assignedUserId }),
    }),
};
