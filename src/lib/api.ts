"use client";
// Typed API client — the single source of truth for frontend ↔ backend contracts.
import { readUiLang } from "./store";
import type { MissionSnapshot } from "./mission/schema";
import type {
  AgentDTO, AgentVersionSummaryDTO, AnalyticsOverview, AnalyticsRange, AppointmentDTO, AuditDTO, AuthUser,
  ApiKeyDTO, AssigneeDTO, ChannelDTO, Citation, ContactDTO, ContactDetailDTO, ConversationDTO, InviteDTO, KnowledgeSourceDTO, LabelColor, LabelDTO, LeadDTO,
  MeResponse, MembershipDTO, MessageDTO, MessagesPageDTO, NotificationDTO, OnboardingStep, PlatformOverview, PlanId, Priority, TeamMemberDTO,
  UsageRecordDTO, UsageSummary, WebhookEndpointDTO, WebhookEvent,
} from "./types";
import type { BillingMode } from "./plans";

export class ApiError extends Error {
  constructor(
    public code: string,
    message: string,
    public status: number,
    public details?: unknown,
  ) {
    super(message);
  }
}

/** Org-scoped reusable reply (ISSUE-127 C2) — defined here (not types.ts) to
 *  keep this task's file-ownership boundary; the picker consumes
 *  id/title/body, timestamps ride along for future sorting. */
export interface CannedResponseDTO {
  id: string;
  title: string;
  body: string;
  createdAt: string;
  updatedAt: string;
}

// ───────────────────────── Auth transport (cookie-only) ─────────────────────────
// ISSUE-013 / D30: the session travels exclusively in the httpOnly
// `wasil_session` cookie (fetch's same-origin default sends it on every call;
// relative paths only — eslint-gated). The old bearer fallback — session
// token persisted in localStorage and attached as `Authorization: Bearer` —
// is REMOVED: a script-readable long-lived credential is exactly what an XSS
// wants to exfiltrate, and the httpOnly cookie it is replaced with is
// invisible to script. The embedded-preview iframe is same-origin with the
// API (one gateway origin), so cookies are first-party there too.
//
// Self-heal for existing browsers: wipe the legacy `wasil_token` localStorage
// key left behind by earlier versions, once per boot.
if (typeof window !== "undefined") {
  try {
    window.localStorage.removeItem("wasil_token");
  } catch {
    /* private mode */
  }
}

const ORG_KEY = "wasil_org_id";

let cachedOrg: string | null = null;

function readStore(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStore(key: string, value: string | null) {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch {
    /* private mode */
  }
}

export function getActiveOrgClientId(): string | null {
  if (cachedOrg === null) cachedOrg = readStore(ORG_KEY);
  return cachedOrg;
}

export function setActiveOrgClientId(orgId: string | null) {
  cachedOrg = orgId;
  writeStore(ORG_KEY, orgId);
}

/** Called when a mid-session 401 drops the session — lets the UI reset to the signed-out state. */
let unauthorizedHandler: (() => void) | null = null;
export function setUnauthorizedHandler(fn: (() => void) | null) {
  unauthorizedHandler = fn;
}

// Endpoints whose 401 means "wrong credentials", not "session expired" —
// they must not trigger the global unauthorized reset.
const AUTH_EXEMPT_PATHS = ["/api/auth/login", "/api/auth/register", "/api/auth/demo-login"];

function authHeaders(): Record<string, string> {
  const h: Record<string, string> = {};
  const org = getActiveOrgClientId();
  if (org) h["x-active-org"] = org;
  return h;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  // FormData bodies must NOT get a JSON content-type — the browser sets the
  // multipart boundary itself (ISSUE-015 file uploads).
  const isForm = typeof FormData !== "undefined" && init?.body instanceof FormData;
  const res = await fetch(path, {
    ...init,
    headers: { ...(isForm ? {} : { "content-type": "application/json" }), ...authHeaders(), ...(init?.headers ?? {}) },
  });
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    /* empty */
  }
  if (!res.ok) {
    const b = body as { code?: string; message?: string; details?: unknown } | null;
    // Expired/revoked session — notify the app so it can reset cached state
    // to the signed-out view (not for auth endpoints, where a 401 simply
    // means wrong credentials).
    if (res.status === 401) {
      if (!AUTH_EXEMPT_PATHS.some((p) => path.startsWith(p))) unauthorizedHandler?.();
    }
    throw new ApiError(b?.code ?? "INTERNAL", b?.message ?? res.statusText, res.status, b?.details);
  }
  return body as T;
}

const post = <T,>(path: string, data?: unknown) =>
  request<T>(path, { method: "POST", body: data === undefined ? undefined : JSON.stringify(data) });
// ISSUE-015 — multipart POST for file uploads (content-type inferred by fetch).
const postForm = <T,>(path: string, form: FormData) => request<T>(path, { method: "POST", body: form });
const patch = <T,>(path: string, data?: unknown) =>
  request<T>(path, { method: "PATCH", body: data === undefined ? undefined : JSON.stringify(data) });
const del = <T,>(path: string) => request<T>(path, { method: "DELETE" });
// ISSUE-127 C2 — optional init (AbortSignal) for search-as-you-type callers
// (⌘K palette): consuming the signal lets TanStack Query abort stale requests
// when the query key changes. Backward compatible: existing callers pass none.
const get = <T,>(path: string, init?: RequestInit) => request<T>(path, init);

/** Streams SSE events from a chat endpoint; returns a cancel function. */
export function streamChat(
  path: string,
  body: unknown,
  onEvent: (evt: { type: string; [k: string]: unknown }) => void,
): () => void {
  const controller = new AbortController();
  (async () => {
    try {
      const res = await fetch(path, {
        method: "POST",
        headers: { "content-type": "application/json", ...authHeaders() },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      if (!res.ok || !res.body) {
        let code = "INTERNAL";
        let message = res.statusText;
        try {
          const j = await res.json();
          code = j.code ?? code;
          message = j.message ?? message;
        } catch { /* noop */ }
        // Mirror request(): an expired session during streaming must reset
        // the app to the signed-out state, instead of surfacing a generic
        // error while "still signed in".
        if (res.status === 401) {
          unauthorizedHandler?.();
        }
        onEvent({ type: "error", code, message });
        onEvent({ type: "end" }); // consumers clear streaming state safely
        return;
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      const processLine = (line: string) => {
        const t = line.trim();
        if (!t.startsWith("data:")) return;
        const payload = t.slice(5).trim();
        if (!payload) return;
        try {
          onEvent(JSON.parse(payload));
        } catch {
          /* skip malformed */
        }
      };
      let buffer = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) processLine(line);
      }
      // A final `data:` line with no trailing newline would otherwise be
      // silently discarded — process it exactly like an in-loop line.
      buffer += decoder.decode();
      if (buffer.trim()) processLine(buffer);
      // Guarantee a terminal event so consumers never stay in "streaming" state
      // when the stream ends without an explicit done/error event.
      onEvent({ type: "end" });
    } catch (e) {
      if ((e as Error).name !== "AbortError") {
        // No localized message here — consumers render their own dict copy for
        // the NETWORK code (a hardcoded EN string leaked into the AR-first UI).
        onEvent({ type: "error", code: "NETWORK" });
        // Safety net: after an error, consumers should also leave streaming state.
        onEvent({ type: "end" });
      }
    }
  })();
  return () => controller.abort();
}

// ───────────────────────── Paged list helpers ─────────────────────────
// List endpoints return an envelope `{ items, hasMore }` (server probes with
// take+1 — no COUNT query). `list()` unwraps to the plain array so existing
// consumers keep working; `listPage()` exposes hasMore for load-more UIs.

// `offset` is the number of rows already received (row-count cursor).
// Conversations, leads and appointments all honor it; knowledge GET has no
// offset yet, so its hasMore is informational until load-more lands there.
// `signal` (ISSUE-127 C2) feeds the ⌘K palette's abort-stale-requests contract.
const listConversationsPage = (params?: { status?: string; channel?: string; agentId?: string; q?: string; priority?: string; assignedUserId?: string; labelId?: string; offset?: number; signal?: AbortSignal }) => {
  const sp = new URLSearchParams();
  if (params?.status) sp.set("status", params.status);
  if (params?.channel) sp.set("channel", params.channel);
  if (params?.agentId) sp.set("agentId", params.agentId);
  if (params?.q) sp.set("q", params.q);
  if (params?.priority) sp.set("priority", params.priority);
  if (params?.assignedUserId) sp.set("assignedUserId", params.assignedUserId);
  if (params?.labelId) sp.set("labelId", params.labelId);
  if (params?.offset) sp.set("offset", String(params.offset));
  const qs = sp.toString();
  return get<{ conversations: ConversationDTO[]; hasMore: boolean }>(`/api/conversations${qs ? `?${qs}` : ""}`, { signal: params?.signal });
};

// C4-b — transcript page fetch (cursor pagination): no `before` = newest
// window + hasMore; `before` (a message id the caller already holds) = one
// page of strictly OLDER messages + hasMore, same chronological order.
const listMessagesPage = (id: string, before?: string) =>
  get<MessagesPageDTO>(
    `/api/conversations/${id}/messages${before ? `?before=${encodeURIComponent(before)}` : ""}`,
  );

const listLeadsPage = (params?: { status?: string; q?: string; offset?: number; conversationId?: string }) => {
  const sp = new URLSearchParams();
  if (params?.status) sp.set("status", params.status);
  if (params?.q) sp.set("q", params.q);
  if (params?.offset) sp.set("offset", String(params.offset));
  if (params?.conversationId) sp.set("conversationId", params.conversationId);
  const qs = sp.toString();
  return get<{ leads: LeadDTO[]; hasMore: boolean }>(`/api/leads${qs ? `?${qs}` : ""}`);
};

const listContactsPage = (params?: { q?: string; offset?: number }) => {
  const sp = new URLSearchParams();
  if (params?.q) sp.set("q", params.q);
  if (params?.offset) sp.set("offset", String(params.offset));
  const qs = sp.toString();
  return get<{ contacts: ContactDTO[]; hasMore: boolean }>(`/api/contacts${qs ? `?${qs}` : ""}`);
};

const listAppointmentsPage = (params?: { status?: string; offset?: number; conversationId?: string }) => {
  const sp = new URLSearchParams();
  if (params?.status) sp.set("status", params.status);
  if (params?.offset) sp.set("offset", String(params.offset));
  if (params?.conversationId) sp.set("conversationId", params.conversationId);
  const qs = sp.toString();
  return get<{ appointments: AppointmentDTO[]; hasMore: boolean }>(`/api/appointments${qs ? `?${qs}` : ""}`);
};

const listKnowledgePage = (params?: { agentId?: string; signal?: AbortSignal }) =>
  get<{ sources: KnowledgeSourceDTO[]; hasMore: boolean }>(
    `/api/knowledge${params?.agentId ? `?agentId=${params.agentId}` : ""}`,
    { signal: params?.signal },
  );

// ───────────────────────── Auth / Org ─────────────────────────

export const api = {
  // C4-a: emailChannel = the EMAIL support channel's honest wiring booleans
  // (webhook secret set / outbound provider set) — no secret values, ever.
  config: () =>
    get<{
      demoMode: boolean;
      emailChannel: { webhookConfigured: boolean; providerConfigured: boolean };
    }>("/api/config"),
  auth: {
    me: () => get<MeResponse>("/api/auth/me"),
    login: async (email: string, password: string, code?: string) => {
      const r = await post<{ user: AuthUser }>(
        "/api/auth/login",
        code ? { email, password, code } : { email, password },
      );
      // Cookie-only auth (D30): the session already lives in the httpOnly
      // cookie set by the login response — nothing is persisted client-side.
      return r.user;
    },
    register: async (data: { email: string; password: string; name: string; orgName?: string; inviteToken?: string }) => {
      const r = await post<{ user: AuthUser }>("/api/auth/register", data);
      return r.user;
    },
    logout: async () => {
      try {
        await post<{ ok: true }>("/api/auth/logout");
      } finally {
        setActiveOrgClientId(null);
      }
      return { ok: true as const };
    },
    demoLogin: async (role?: string) => {
      const r = await post<{ user: AuthUser }>("/api/auth/demo-login", role ? { role } : undefined);
      return r.user;
    },
    forgotPassword: (email: string) => post<{ ok: true }>("/api/auth/forgot-password", { email }),
    resetPassword: (token: string, password: string) => post<{ ok: true }>("/api/auth/reset-password", { token, password }),
    changePassword: (currentPassword: string, newPassword: string) =>
      post<{ ok: true }>("/api/auth/password", { currentPassword, newPassword }),
    resendVerification: () => post<{ ok: true }>("/api/auth/resend-verification", {}),
    twoFa: (data: { action: "setup" | "enable" | "disable"; secret?: string; code?: string; currentPassword?: string }) =>
      post<{ secret?: string; uri?: string; twoFactorEnabled?: boolean }>("/api/auth/2fa", data),
    sessionsList: () =>
      get<{ sessions: Array<{ id: string; createdAt: string; expiresAt: string; current: boolean; device: string }> }>(
        "/api/auth/sessions",
      ),
    sessionRevoke: (id: string) => del<{ ok: true }>(`/api/auth/sessions/${id}`),
  },
  org: {
    create: (data: { name: string; industry?: string; website?: string }) => post<{ org: MembershipDTO["org"] }>("/api/org", data),
    update: (data: Partial<{ name: string; industry: string; website: string; description: string; locale: string; dataRetentionDays: number; onboardingDismissed: boolean }>) =>
      patch<{ org: MembershipDTO["org"] }>("/api/org/settings", data),
    switch: async (orgId: string) => {
      const r = await post<{ ok: true }>("/api/org/switch", { orgId });
      setActiveOrgClientId(orgId);
      return r;
    },
    memberships: () => get<MembershipDTO[]>("/api/org/memberships"),
  },
  team: {
    list: () => get<{ members: TeamMemberDTO[]; invites: InviteDTO[] }>("/api/team"),
    // POST returns the raw token exactly once (hash-at-rest, SEC-1); the team
    // list DTOs carry only a display prefix.
    invite: (email: string, role: string) => post<{ invite: InviteDTO & { token: string } }>("/api/team/invite", { email, role }),
    // ISSUE-107: signed-in invitee accepts their own pending invite (email-bound).
    accept: (token: string) => post<{ ok: boolean; orgName: string; role: string; alreadyMember: boolean }>("/api/team/accept", { token }),
    setRole: (membershipId: string, role: string) => patch<{ ok: true }>("/api/team/role", { membershipId, role }),
    transferOwnership: (membershipId: string) => post<{ ok: true }>("/api/team/transfer-ownership", { membershipId }),
    remove: (membershipId: string) => del<{ ok: true }>(`/api/team/${membershipId}`),
    revokeInvite: (inviteId: string) => post<{ ok: true }>("/api/team/revoke", { inviteId }),
  },
  onboarding: {
    get: () => get<{ steps: OnboardingStep[]; dismissed: boolean }>("/api/onboarding"),
  },
  agents: {
    list: () => get<AgentDTO[]>("/api/agents"),
    get: (id: string) => get<AgentDTO>(`/api/agents/${id}`),
    create: (data: Partial<AgentDTO> & { name: string }) => post<AgentDTO>("/api/agents", data),
    update: (id: string, data: Partial<AgentDTO>) => patch<AgentDTO>(`/api/agents/${id}`, data),
    remove: (id: string) => del<{ ok: true }>(`/api/agents/${id}`),
    duplicate: (id: string) => post<AgentDTO>(`/api/agents/${id}/duplicate`),
    publish: (id: string) => post<AgentDTO>(`/api/agents/${id}/publish`),
    pause: (id: string) => post<AgentDTO>(`/api/agents/${id}/pause`),
    resume: (id: string) => post<AgentDTO>(`/api/agents/${id}/resume`),
    archive: (id: string) => post<AgentDTO>(`/api/agents/${id}/archive`),
    versions: (id: string) => get<AgentVersionSummaryDTO[]>(`/api/agents/${id}/versions`),
    version: (id: string, version: number) => get<AgentDTO>(`/api/agents/${id}/versions/${version}`),
    rollback: (id: string, version: number) => post<AgentDTO>(`/api/agents/${id}/rollback`, { version }),
    stats: (id: string) =>
      get<{ conversations30d: number; messages30d: number; escalations30d: number; leads30d: number; appointments30d: number; coverage: number }>(
        `/api/agents/${id}/stats`,
      ),
  },
  knowledge: {
    /** @deprecated array view — use {@link listPage} when wiring load-more. */
    list: (params?: { agentId?: string }) => listKnowledgePage(params).then((p) => p.sources),
    listPage: listKnowledgePage,
    addText: (data: { title: string; text: string; agentId?: string; type?: "TEXT" | "FAQ" }) =>
      post<KnowledgeSourceDTO>("/api/knowledge/text", data),
    addFaq: (data: { question: string; answer: string; agentId?: string }) => post<KnowledgeSourceDTO>("/api/knowledge/faq", data),
    addUrl: (data: { url: string; agentId?: string; crawl?: boolean }) => post<KnowledgeSourceDTO>("/api/knowledge/url", data),
    uploadFile: (file: File, agentId?: string) => {
      const fd = new FormData();
      fd.append("file", file);
      if (agentId) fd.append("agentId", agentId);
      return postForm<KnowledgeSourceDTO>("/api/knowledge/upload", fd);
    },
    get: (id: string) => get<KnowledgeSourceDTO & { chunks?: { id: string; idx: number; content: string }[] }>(`/api/knowledge/${id}`),
    reprocess: (id: string) => post<KnowledgeSourceDTO>(`/api/knowledge/${id}/reprocess`),
    /** Admin maintenance: re-embeds chunks stamped with an outdated embedding model. */
    reindex: () => post<{ sources: number; chunks: number }>("/api/knowledge/reindex"),
    remove: (id: string) => del<{ ok: true }>(`/api/knowledge/${id}`),
  },
  conversations: {
    /** @deprecated array view — use {@link listPage} when wiring load-more. */
    list: (params?: { status?: string; channel?: string; agentId?: string; q?: string }) =>
      listConversationsPage(params).then((p) => p.conversations),
    listPage: listConversationsPage,
    get: (id: string) => get<ConversationDTO>(`/api/conversations/${id}`),
    /** Newest-window view (C4-b): unwraps the page envelope so the inbox's
     *  polling query keeps its MessageDTO[] contract. Use {@link messagesPage}
     *  when you need `hasMore` or a `before` cursor page. */
    messages: (id: string) => listMessagesPage(id).then((p) => p.messages),
    /** C4-b — cursor pagination ("load older"): see listMessagesPage. */
    messagesPage: listMessagesPage,
    send: (id: string, data: { content: string; asNote?: boolean }) =>
      post<MessageDTO>(`/api/conversations/${id}/messages`, data),
    assign: (id: string) => post<ConversationDTO>(`/api/conversations/${id}/assign`),
    takeover: (id: string) => post<ConversationDTO>(`/api/conversations/${id}/takeover`),
    resumeAi: (id: string) => post<ConversationDTO>(`/api/conversations/${id}/resume-ai`),
    resolve: (id: string) => post<ConversationDTO>(`/api/conversations/${id}/resolve`),
    /** ISSUE-127 C3 — zeroes the unread badge (fired on inbox selection). */
    read: (id: string) => post<{ ok: boolean; unreadCount: number }>(`/api/conversations/${id}/read`),
    /** Staff triage metadata (ISSUE-122): any subset of priority / assignee /
     *  labels. `labelIds` is a replace-set; `assignedUserId: null` unassigns;
     *  `pinned` toggles the ISSUE-127 C2 keep-in-view flag. */
    update: (id: string, data: { priority?: Priority; assignedUserId?: string | null; labelIds?: string[]; pinned?: boolean }) =>
      patch<ConversationDTO>(`/api/conversations/${id}`, data),
    /** Acting-member candidates for the assign control (id + name only). */
    assignees: () => get<{ assignees: AssigneeDTO[] }>("/api/conversations/assignees"),
    /** Regenerate (or backfill) the persisted AI summary — 502s surface the server's Arabic message. */
    summary: (id: string) => post<{ summary: string; at: string }>(`/api/conversations/${id}/summary`),
    /** AI-drafted reply for the composer — 409 (Arabic) while AI_HANDLING/RESOLVED. */
    suggestReply: (id: string) => post<{ draft: string }>(`/api/conversations/${id}/suggest-reply`),
  },
  labels: {
    list: () => get<{ labels: LabelDTO[] }>("/api/labels"),
    create: (data: { name: string; color?: LabelColor }) => post<LabelDTO>("/api/labels", data),
    update: (id: string, data: { name?: string; color?: LabelColor }) => patch<LabelDTO>(`/api/labels/${id}`, data),
    remove: (id: string) => del<{ ok: true }>(`/api/labels/${id}`),
  },
  cannedResponses: {
    /** Org reply kit (ISSUE-127 C2) — oldest-first for a stable picker order. */
    list: () => get<{ cannedResponses: CannedResponseDTO[] }>("/api/canned-responses"),
    create: (data: { title: string; body: string }) => post<CannedResponseDTO>("/api/canned-responses", data),
    update: (id: string, data: { title?: string; body?: string }) =>
      patch<CannedResponseDTO>(`/api/canned-responses/${id}`, data),
    remove: (id: string) => del<{ ok: true }>(`/api/canned-responses/${id}`),
  },
  leads: {
    /** @deprecated array view — use {@link listPage} when wiring load-more. */
    list: (params?: { status?: string; q?: string; conversationId?: string }) => listLeadsPage(params).then((p) => p.leads),
    listPage: listLeadsPage,
    create: (data: { name: string; phone?: string; email?: string; interest?: string; conversationId?: string }) =>
      post<LeadDTO>("/api/leads", data),
    update: (id: string, data: Partial<{ status: string; notes: string | null; interest: string | null; assignedUserId: string | null; name: string; phone: string | null; email: string | null }>) =>
      patch<LeadDTO>(`/api/leads/${id}`, data),
    remove: (id: string) => del<{ ok: true }>(`/api/leads/${id}`),
  },
  contacts: {
    list: listContactsPage,
    /** Enriched detail — null when the id is foreign or unknown (no 404 noise). */
    get: (id: string) => get<{ contact: ContactDetailDTO | null }>(`/api/contacts?id=${encodeURIComponent(id)}`),
  },
  appointments: {
    /** @deprecated array view — use {@link listPage} when wiring load-more. */
    list: (params?: { status?: string; conversationId?: string }) => listAppointmentsPage(params).then((p) => p.appointments),
    listPage: listAppointmentsPage,
    update: (id: string, data: { status?: string; notes?: string }) => patch<AppointmentDTO>(`/api/appointments/${id}`, data),
  },
  analytics: {
    overview: (range?: AnalyticsRange) => {
      const sp = new URLSearchParams();
      if (range) sp.set("range", range.key);
      if (range?.from) sp.set("from", range.from);
      if (range?.to) sp.set("to", range.to);
      const qs = sp.toString();
      return get<AnalyticsOverview>(`/api/analytics/overview${qs ? `?${qs}` : ""}`);
    },
  },
  usage: {
    summary: () => get<UsageSummary>("/api/usage/summary"),
    records: (limit = 50) => get<UsageRecordDTO[]>(`/api/usage/records?limit=${limit}`),
  },
  billing: {
    // Billing truth (ISSUE-110 phase 3): `mode` is the explicit deployment
    // state (live | sandbox | unavailable); `sandbox` stays as a derived
    // boolean for older consumers.
    plans: () => get<{ plans: { id: PlanId; priceSAR: number }[]; mode: BillingMode; sandbox: boolean; provider: "sandbox" | "stripe" | "moyasar" }>("/api/billing/plans"),
    // Live flow returns a hosted-checkout `url` the caller must navigate to;
    // sandbox flow applies the plan immediately ({ ok: true }).
    subscribe: (plan: PlanId) => post<{ ok?: boolean; url?: string; plan: PlanId }>("/api/billing/subscribe", { plan }),
  },
  channels: {
    list: () => get<ChannelDTO[]>("/api/channels"),
    connectWhatsapp: (data: { phone: string; displayName?: string }) => post<ChannelDTO>("/api/channels/whatsapp", data),
    disconnect: (id: string) => post<{ ok: true }>(`/api/channels/${id}/disconnect`),
    simulateInbound: (data: { from: string; text: string }) => post<{ conversationId: string }>("/api/channels/whatsapp/simulate", data),
  },
  audit: {
    list: (limit = 100) => get<AuditDTO[]>(`/api/audit?limit=${limit}`),
  },
  platform: {
    overview: () => get<PlatformOverview>("/api/platform/overview"),
    orgAction: (body: { orgId: string; action: "SET_PLAN" | "SUSPEND" | "UNSUSPEND"; plan?: string }) =>
      post<{ ok: boolean }>("/api/platform/org", body),
  },
  notifications: {
    list: () => get<{ notifications: NotificationDTO[]; unreadCount: number }>("/api/notifications"),
    markRead: (ids?: string[], all?: boolean) =>
      patch<{ ok: true }>("/api/notifications", all ? { all: true } : { ids }),
  },
  apiKeys: {
    list: () => get<{ keys: ApiKeyDTO[] }>("/api/api-keys"),
    create: (name: string) => post<{ key: ApiKeyDTO; secret: string }>("/api/api-keys", { name }),
    revoke: (id: string) => del<{ ok: true }>(`/api/api-keys/${id}`),
  },
  webhooks: {
    list: () => get<{ webhooks: WebhookEndpointDTO[] }>("/api/webhooks"),
    create: (data: { url: string; events: WebhookEvent[]; description?: string }) =>
      post<{ webhook: WebhookEndpointDTO; secret: string }>("/api/webhooks", data),
    update: (id: string, data: Partial<{ active: boolean; url: string; events: WebhookEvent[]; description: string }>) =>
      patch<WebhookEndpointDTO>(`/api/webhooks/${id}`, data),
    remove: (id: string) => del<{ ok: true }>(`/api/webhooks/${id}`),
    test: (id: string) => post<{ ok: boolean; status: number }>(`/api/webhooks/${id}/test`),
  },
  data: {
    exportAll: () => get<{ json: string }>("/api/data/export"),
    /** Destructive wipe — requires the OWNER's password as re-auth proof. */
    deleteAll: (orgName: string, password: string) => post<{ ok: true }>("/api/data/delete-all", { confirmName: orgName, password }),
  },
  demo: {
    seed: () => post<{ ok: true }>("/api/demo/seed"),
  },
};

/**
 * Localized error text for the UI. Server messages are Arabic-first; when the
 * interface runs in English and the server returned Arabic text, substitute a
 * code-mapped English message instead of showing Arabic in the EN UI.
 */
const ERROR_MESSAGES_EN: Record<string, string> = {
  UNAUTHORIZED: "Invalid email or password",
  FORBIDDEN: "You don't have permission for this action",
  NOT_FOUND: "The requested item was not found",
  CONFLICT: "This record conflicts with an existing one — refresh and try again",
  VALIDATION: "Check the entered values and try again",
  RATE_LIMIT: "Too many attempts — wait a moment and try again",
  QUOTA_EXCEEDED: "Monthly message limit reached — upgrade to continue",
  QUOTA: "Plan limit reached — upgrade to continue",
  INTERNAL: "Something went wrong — try again",
};

export function errorMessage(err: unknown, fallback?: string): string {
  const lang = readUiLang();
  const defaultFallback = lang === "en" ? ERROR_MESSAGES_EN.INTERNAL : "حدث خطأ — أعد المحاولة";
  const fb = fallback ?? defaultFallback;
  if (err instanceof ApiError) {
    if (err.code === "QUOTA_EXCEEDED")
      return lang === "en"
        ? ERROR_MESSAGES_EN.QUOTA_EXCEEDED
        : "استهلكت رصيد رسائل خطتك لهذا الشهر — رقِّ الخطة للمتابعة";
    if (err.code === "RATE_LIMIT")
      return lang === "en" ? ERROR_MESSAGES_EN.RATE_LIMIT : "محاولات كثيرة — انتظر قليلًا ثم أعد المحاولة";
    if (err.code === "NETWORK")
      return lang === "en" ? "Network error — check your connection" : "خطأ في الشبكة — تحقق من اتصالك";
    const msg = err.message || fb;
    // Arabic server message in an English UI → map by code (generic EN copy).
    if (lang === "en" && /[\u0600-\u06FF]/.test(msg)) {
      return ERROR_MESSAGES_EN[err.code] ?? ERROR_MESSAGES_EN.INTERNAL;
    }
    return msg;
  }
  // Non-ApiError rejections (offline TypeError, etc.) must not leak an Arabic
  // fallback into the EN UI.
  return fb;
}

/**
 * Localized copy for SSE turn errors (chat engine / streamChat fallback).
 * Engine messages are Arabic-only; rendering them verbatim leaked Arabic copy
 * into the English UI (playground toast + system bubble). Unknown codes fall
 * back to the server message, then the generic line — mirrors the widget's
 * ERR_COPY table. Keep codes in sync with SSE_ERROR_CODES (src/lib/types.ts).
 */
const SSE_ERROR_MESSAGES: Record<string, { ar: string; en: string }> = {
  NOT_FOUND: {
    ar: "المحادثة غير متاحة — ابدأ محادثة جديدة",
    en: "Conversation unavailable — start a new one",
  },
  AGENT_PAUSED: {
    ar: "الوكيل موقوف — فعّله للاختبار",
    en: "Agent paused — resume it to test",
  },
  AGENT_ARCHIVED: {
    ar: "الوكيل مؤرشف — استرجعه للاختبار",
    en: "Agent archived — restore it to test",
  },
  HUMAN_HANDLING: {
    ar: "المحادثة مع موظف — استأنف الذكاء للمتابعة",
    en: "Conversation is with staff — resume AI to continue",
  },
  AI_PROVIDER: {
    ar: "تعذر توليد الرد — أعد المحاولة",
    en: "Couldn't generate a reply — try again",
  },
  AI_EMPTY: {
    ar: "لم يصل رد من النموذج — أعد المحاولة",
    en: "No reply from the model — try again",
  },
};

export function sseErrorMessage(code: unknown, fallback?: string): string {
  const lang = readUiLang();
  const key = typeof code === "string" ? code : "";
  const entry = SSE_ERROR_MESSAGES[key];
  if (entry) return entry[lang];
  if (typeof fallback === "string" && fallback) {
    // Arabic server copy in an EN UI → generic code map, else generic line.
    if (lang === "en" && /[\u0600-\u06FF]/.test(fallback)) {
      return ERROR_MESSAGES_EN[key] ?? ERROR_MESSAGES_EN.INTERNAL;
    }
    return fallback;
  }
  return lang === "en" ? ERROR_MESSAGES_EN.INTERNAL : "حدث خطأ — أعد المحاولة";
}

export type { Citation };

/**
 * Authenticated CSV download — streams the response into a blob and triggers
 * the browser's save dialog. Shared by the leads and analytics exports so the
 * auth plumbing lives in ONE place (cookie-only, like every other client
 * call). The server's Content-Disposition filename wins when present;
 * `filename` is the fallback.
 */
export async function downloadCsv(path: string, filename: string): Promise<void> {
  const res = await fetch(path, { headers: authHeaders() });
  if (!res.ok) {
    let code = "INTERNAL";
    let message = res.statusText;
    try {
      const j = await res.json();
      code = j.code ?? code;
      message = j.message ?? message;
    } catch {
      /* non-JSON error body */
    }
    if (res.status === 401) {
      unauthorizedHandler?.();
    }
    throw new ApiError(code, message, res.status);
  }
  const cd = res.headers.get("content-disposition");
  const m = cd ? /filename="?([^";]+)"?/i.exec(cd) : null;
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = m?.[1] ?? filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Mission Control snapshot (ISSUE-098 / D27) — the computed read-only view of
 * `mission/state.json`. Authenticated (any console role); relative path only.
 */
export function getMissionSnapshot(): Promise<MissionSnapshot> {
  return request<MissionSnapshot>("/api/mission");
}
