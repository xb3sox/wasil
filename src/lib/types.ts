// Shared domain types & constants (client + server safe)

export type Role = "OWNER" | "ADMIN" | "AGENT_MANAGER" | "SUPPORT_AGENT" | "VIEWER";
export const ROLES: Role[] = ["OWNER", "ADMIN", "AGENT_MANAGER", "SUPPORT_AGENT", "VIEWER"];

export type AgentStatus = "DRAFT" | "ACTIVE" | "PAUSED" | "ARCHIVED";
export type AgentPurpose = "SUPPORT" | "SALES" | "APPOINTMENTS" | "GENERAL";
export type Tone = "PROFESSIONAL" | "FRIENDLY" | "CONCISE" | "SAUDI";
export type ResponseLength = "CONCISE" | "BALANCED" | "DETAILED";

export type KnowledgeType = "PDF" | "TXT" | "MD" | "DOCX" | "CSV" | "JSON" | "URL" | "FAQ" | "TEXT";
export type KnowledgeStatus = "PENDING" | "PROCESSING" | "READY" | "FAILED";

export type Channel = "WIDGET" | "WHATSAPP" | "WHATSAPP_SIM" | "PLAYGROUND" | "EMAIL";
export type ConversationStatus = "OPEN" | "AI_HANDLING" | "ESCALATED" | "HUMAN_HANDLING" | "WAITING" | "RESOLVED";
export type HandlingMode = "AI" | "HUMAN";
/** Staff triage priority (ISSUE-122) — NORMAL is the backfilled default. */
export type Priority = "URGENT" | "HIGH" | "NORMAL" | "LOW";
export const PRIORITIES: Priority[] = ["URGENT", "HIGH", "NORMAL", "LOW"];
/** Theme-token keys a Label color may take — rendered via color-mix() over
 *  var(--key); never raw CSS colors (AGENTS.md styling law). */
export const LABEL_COLORS = ["primary", "destructive", "warning", "success", "chart-1", "chart-3", "chart-5"] as const;
export type LabelColor = (typeof LABEL_COLORS)[number];
export type SenderType = "VISITOR" | "AI" | "AGENT" | "NOTE" | "SYSTEM";

export type LeadStatus = "NEW" | "QUALIFIED" | "CONTACTED" | "CONVERTED" | "LOST";
export type AppointmentStatus = "REQUESTED" | "CONFIRMED" | "REJECTED" | "CANCELLED" | "COMPLETED";
export type PlanId = "TRIAL" | "STARTER" | "GROWTH" | "BUSINESS" | "ENTERPRISE";

export interface Citation {
  sourceId: string;
  title: string;
  idx: number;
  score: number;
}

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  locale: string;
  emailVerified: boolean;
  twoFactorEnabled: boolean;
  /** Wasil staff — unlocks the platform operations view (tenant management). */
  isPlatformAdmin?: boolean;
}

// ───────────────────────── Platform operations (Wasil staff) ─────────────────────────

export interface PlatformTenant {
  id: string;
  name: string;
  slug: string;
  plan: string;
  suspendedAt: string | null;
  trialEndsAt: string | null;
  isDemo: boolean;
  createdAt: string;
  members: number;
  agents: number;
  messages30d: number;
}

export interface PlatformAuditRow {
  id: string;
  action: string;
  actorRef: string | null;
  orgName: string | null;
  createdAt: string;
}

export interface PlatformOverview {
  kpis: {
    orgs: number;
    users: number;
    agents: number;
    conversations30d: number;
    messages30d: number;
    suspended: number;
    trialing: number;
  };
  tenants: PlatformTenant[];
  recentAudit: PlatformAuditRow[];
}

/** Platform growth funnels (ISSUE-110 phase 7) — cross-org, demo orgs excluded. */
export interface PlatformFunnels {
  generatedAt: string;
  /** Funnel steps with DISTINCT-org counts per event (lifetime). */
  funnels: {
    id: string;
    label: string;
    steps: { event: string; orgs: number }[];
  }[];
  /** Funnels that cannot be computed honestly yet, with the reason. */
  unavailable: { id: string; reason: string }[];
}

export interface OrgDTO {
  id: string;
  name: string;
  slug: string;
  industry?: string | null;
  website?: string | null;
  description?: string | null;
  plan: PlanId;
  planActivatedAt?: string | null;
  locale: string;
  timezone: string;
  currency: string;
  dataRetentionDays: number;
  onboardingDismissed: boolean;
  isDemo?: boolean;
  createdAt: string;
}

export interface MembershipDTO {
  org: OrgDTO;
  role: Role;
}

export interface MeResponse {
  user: AuthUser | null;
  memberships: MembershipDTO[];
  activeOrgId: string | null;
}

export interface AgentDTO {
  id: string;
  orgId: string;
  publicId: string;
  name: string;
  description?: string | null;
  purpose: AgentPurpose;
  status: AgentStatus;
  defaultLanguage: string;
  tone: Tone;
  responseLength: ResponseLength;
  greeting?: string | null;
  instructions?: string | null;
  escalationRules?: string | null;
  model: string;
  temperature: number;
  dataCapture: Record<string, unknown>;
  actions: AgentActions;
  widgetConfig: WidgetConfig;
  allowedOrigins: string[];
  usageLimitMessages?: number | null;
  /** ISSUE-127 C2 — business-hours gate (parsed from Agent.businessHours JSON;
   * "{}" the schema default parses to the always-on config below). */
  businessHours: BusinessHoursConfig;
  version: number;
  createdAt: string;
  updatedAt: string;
}

/* ── Business hours (ISSUE-127 C2) ── */

/** One opening window on a day — "HH:MM" 24h local (org timezone). */
export interface BusinessHoursWindow {
  open: string;
  close: string;
}

/** Day keys follow the Saudi week: "0" = Sunday … "6" = Saturday. */
export type BusinessHoursDayKey = "0" | "1" | "2" | "3" | "4" | "5" | "6";

/**
 * Agent.businessHours JSON shape (ISSUE-127 C2). The schema default "{}" means
 * always-on; serialize/parseBusinessHours degrade it to
 * `{ enabled: false, days: {} }`. `close < open` marks an overnight window
 * spanning midnight into the next day.
 */
export interface BusinessHoursConfig {
  enabled: boolean;
  /** Auto-responder text sent instead of an AI reply outside hours; blank/absent
   * falls back to the localized default (chat-engine, conversation language). */
  awayMessage?: string;
  days: Partial<Record<BusinessHoursDayKey, BusinessHoursWindow[]>>;
}

/** Version-history index row (GET /api/agents/[id]/versions — ISSUE-124). */
export interface AgentVersionSummaryDTO {
  version: number;
  publishedAt: string;
}

export interface AgentActions {
  captureLead?: boolean;
  appointmentBooking?: boolean;
  appointmentServices?: string[];
  escalateOnUnknown?: boolean;
  /** Chatbase-style AI Actions: agent calls external HTTP APIs mid-conversation. */
  customActions?: CustomAction[];
}

export interface CustomAction {
  id: string;
  name: string;
  description: string;
  method: "GET" | "POST";
  /** May contain "{query}" — replaced with the URL-encoded latest user message. */
  url: string;
  headers?: Record<string, string>;
  body?: string;
  triggerKeywords: string[];
}

/**
 * Pre-chat form (ISSUE-127 C3) — optional identity gate on the widget's FIRST
 * session. Absent = disabled (the PII-free-by-default posture; the form is an
 * explicit per-agent opt-in). When enabled, at least one field must be asked
 * (write-path zod refine) — a form with nothing to fill is a dead screen.
 */
export interface WidgetPreChatConfig {
  enabled: boolean;
  askName: boolean;
  askPhone: boolean;
}

export interface WidgetConfig {
  color?: string;
  position?: "start" | "end";
  welcomeMessage?: string;
  displayName?: string;
  /** Chatbase-style prompt starters shown under the greeting (max 4). */
  suggestedPrompts?: string[];
  /** "Powered by واصل" badge — on by default; can be disabled (white-label). */
  showBranding?: boolean;
  /** Auto-open the panel after N seconds (0 = off). */
  delay?: number;
  /** Hide the branding badge (white-label). ANDed with showBranding. */
  hideBranding?: boolean;
  /** 1–2 grapheme letter shown in the header avatar; ""/absent = derive from displayName. */
  avatarInitial?: string;
  /** ISSUE-127 C3 — pre-chat name/phone form (opt-in; absent = PII-free default). */
  preChat?: WidgetPreChatConfig;
}

export interface KnowledgeSourceDTO {
  id: string;
  orgId: string;
  agentId?: string | null;
  type: KnowledgeType;
  /** Crawler stats (URL sources only). */
  pagesFound?: number;
  pagesFailed?: number;
  title: string;
  location?: string | null;
  status: KnowledgeStatus;
  error?: string | null;
  sizeBytes?: number | null;
  charCount?: number | null;
  language?: string | null;
  chunkCount?: number;
  lastProcessedAt?: string | null;
  createdAt: string;
}

export interface MessageDTO {
  id: string;
  conversationId: string;
  senderType: SenderType;
  senderRef?: string | null;
  content: string;
  deliveryStatus: string;
  meta?: MessageMeta | null;
  rating?: "UP" | "DOWN" | null;
  ratingNote?: string | null;
  createdAt: string;
}

/** C4-b — transcript page envelope (cursor pagination). GET
 * /api/conversations/[id]/messages returns this for cursor AND no-cursor
 * calls alike; `hasMore` says whether messages older than this page exist.
 * The api client unwraps `.messages` for the inbox's newest-window query, so
 * pre-C4-b array consumers keep working unchanged. */
export interface MessagesPageDTO {
  messages: MessageDTO[];
  hasMore: boolean;
}

/** C4-b — transcript page size, shared by the messages route (Prisma `take`)
 * and the inbox chat pane (its pre-fetch "window looks full → maybe older
 * history" heuristic). One constant, no drift. */
export const MESSAGES_PAGE_SIZE = 300;

export interface MessageMeta {
  citations?: Citation[];
  tokens?: number;
  simulation?: boolean;
  escalated?: boolean;
  /** Raw ESCALATION_REASONS key (ISSUE-125) — the model's own handoff cause
   * for THIS reply, language-independent (the conversation-level
   * escalationReason column stores the localized label and is overwritten by
   * later escalations; this per-message key is what knowledge-gap mining
   * aggregates). */
  escalationReason?: string;
  note?: boolean;
  direction?: "rtl" | "ltr";
  /** ISSUE-127 C2 — true on the business-hours auto-responder row (an AI-role
   * message emitted by the away flow, not a model generation) so ops/inbox can
   * tell canned outside-hours replies from real answers. */
  away?: boolean;
  /* ISSUE-127 C3 — in-thread CSAT state machine (WhatsApp + widget parity).
   * Lives HERE (Message.meta) because no schema change is allowed: the prompt
   * row IS the state. PENDING = awaiting the customer's 👍/👎; CAPTURED = a
   * bare emoji was rated; ANSWERED = any other reply cleared it; THANKED
   * marks the thank-you row itself. See src/lib/server/csat.ts. */
  csat?: "PENDING" | "CAPTURED" | "ANSWERED" | "THANKED";
  /** Language the CSAT prompt (and its thank-you) render in — a bare 👍
   *  carries no script to detect, so the thanks reuses the prompt's choice. */
  csatLang?: "ar" | "en";
  /** On the captured visitor row: the rating the bare emoji mapped to. */
  csatRating?: "UP" | "DOWN";
  /** Email channel threading state (C4-a) — stamped on every inbound EMAIL
   *  visitor row by the webhook. `messageId` is the CANONICAL (bracket-stripped,
   *  trimmed) provider message id — identical to the row's providerMessageId —
   *  so an outbound reply can build In-Reply-To/References headers and a later
   *  inbound can thread back onto this conversation. Subject rides along so the
   *  reply's "Re:" line answers the customer's own subject. */
  email?: {
    messageId: string;
    subject?: string;
    inReplyTo?: string | null;
    references?: string | null;
  };
}

// ───────────────────────── Chatbase-parity additions ─────────────────────────

export type NotificationType = "ESCALATION" | "LEAD" | "APPOINTMENT" | "SYSTEM";

export interface NotificationDTO {
  id: string;
  type: NotificationType;
  title: string;
  body?: string | null;
  resourceRef?: string | null;
  read: boolean;
  createdAt: string;
}

export interface ApiKeyDTO {
  id: string;
  name: string;
  prefix: string;
  lastUsedAt?: string | null;
  revokedAt?: string | null;
  createdAt: string;
}

export interface WebhookEndpointDTO {
  id: string;
  url: string;
  description?: string | null;
  events: string[];
  active: boolean;
  lastStatus?: number | null;
  lastDeliveryAt?: string | null;
  failCount: number;
  createdAt: string;
}

export const WEBHOOK_EVENTS = [
  "lead.created",
  "conversation.escalated",
  "appointment.created",
] as const;
export type WebhookEvent = (typeof WEBHOOK_EVENTS)[number];

export interface ConversationDTO {
  id: string;
  orgId: string;
  agentId: string;
  agentName?: string;
  contactId?: string | null;
  contactName?: string | null;
  contactPhone?: string | null;
  contactEmail?: string | null;
  channel: Channel;
  status: ConversationStatus;
  handlingMode: HandlingMode;
  priority: Priority;
  assignedUserId?: string | null;
  assignedUserName?: string | null;
  visitorId?: string | null;
  escalationReason?: string | null;
  title?: string | null;
  /** Applied triage labels (org taxonomy, ISSUE-122) — list order = creation order. */
  labels?: LabelDTO[];
  /** AI handoff summary (Chatbase-parity) — generated on takeover or on demand. */
  aiSummary?: string | null;
  aiSummaryAt?: string | null;
  lastMessagePreview?: string | null;
  lastMessageAt: string;
  messageCount?: number;
  createdAt: string;
  /** ISSUE-127 C2 — owner's keep-in-view flag; pinned rows sort to the list
   *  top (server: pinned DESC, pinnedAt DESC, then lastMessageAt DESC). */
  pinned: boolean;
  /** ISSUE-127 C3 — unread badge (chatcn 99+ pattern): count of inbound
   *  (visitor/WhatsApp) messages since a staff member last opened the
   *  thread. Incremented on ingest (widget message + WhatsApp webhook),
   *  zeroed by POST /api/conversations/[id]/read. Org-level (single shared
   *  team) — per-user read state is out of scope for the SMB persona. */
  unreadCount: number;
}

/** Org label taxonomy row (ISSUE-122). */
export interface LabelDTO {
  id: string;
  name: string;
  color: LabelColor;
  createdAt: string;
}

/** Acting-assignee candidate (ISSUE-122): id + display name ONLY — a
 *  least-privilege split from the ADMIN-gated /api/team payload (no emails,
 *  no roles, no invite state). VIEWERs are excluded — they cannot act. */
export interface AssigneeDTO {
  id: string;
  name: string;
}

export interface LeadDTO {
  id: string;
  orgId: string;
  contactId?: string | null;
  conversationId?: string | null;
  name: string;
  phone?: string | null;
  email?: string | null;
  interest?: string | null;
  status: LeadStatus;
  assignedUserId?: string | null;
  assignedUserName?: string | null;
  notes?: string | null;
  source: string;
  createdAt: string;
  updatedAt: string;
}

/** Contacts directory row (GET /api/contacts) — rolled-up activity counts. */
export interface ContactDTO {
  id: string;
  orgId: string;
  name: string | null;
  phone: string | null;
  email: string | null;
  visitorId: string | null;
  channel: string | null;
  conversationCount: number;
  leadCount: number;
  appointmentCount: number;
  lastConversationAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Enriched detail (GET /api/contacts?id=…) — the linked conversations + leads. */
export interface ContactDetailDTO extends ContactDTO {
  conversations: {
    id: string;
    title: string | null;
    status: string;
    channel: string | null;
    agentName: string;
    lastMessageAt: string;
  }[];
  leads: {
    id: string;
    name: string;
    status: string;
    interest: string | null;
    createdAt: string;
  }[];
}

export interface AppointmentDTO {
  id: string;
  orgId: string;
  contactId?: string | null;
  conversationId?: string | null;
  contactName?: string | null;
  service: string;
  preferredDate: string;
  preferredTime: string;
  timezone: string;
  status: AppointmentStatus;
  notes?: string | null;
  createdAt: string;
}

export interface UsageSummary {
  usedMessages: number;
  inputTokens: number;
  outputTokens: number;
  providerCost: number;
  billableUnits: number;
  limitMessages: number;
  periodStart: string;
  /** TRIAL plan only: trial deadline (ISO) — null on paid plans. */
  trialEndsAt?: string | null;
  /** True when the trial window passed — chat turns are blocked until upgrade. */
  trialExpired?: boolean;
}

export interface UsageRecordDTO {
  id: string;
  agentId?: string | null;
  agentName?: string | null;
  operation: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  providerCost: number;
  billableUnits: number;
  createdAt: string;
}

export interface OnboardingStep {
  key: string;
  done: boolean;
  /** ISSUE-107 P3-1: best deep-link target for agent-scoped steps — the
   * earliest DRAFT agent (falling back to the earliest non-archived one).
   * Null when the org has no agent yet; the UI falls back to the org-wide
   * view (with several agents, one specific pick would be a guess). */
  agentId?: string | null;
}

export interface AnalyticsRange {
  key: "today" | "7d" | "30d" | "custom";
  from?: string;
  to?: string;
}

export interface AnalyticsOverview {
  range: AnalyticsRange;
  totals: {
    conversations: number;
    messages: number;
    aiHandled: number;
    escalations: number;
    resolved: number;
    leads: number;
    appointments: number;
    /** Resolved-in-range ÷ created-in-range × 100 (one decimal); null when no conversations in range. */
    resolutionRate: number | null;
    inputTokens: number;
    outputTokens: number;
    providerCost: number;
    billableUnits: number;
  };
  series: { day: string; conversations: number; messages: number; leads: number }[];
  byChannel: { channel: string; count: number }[];
  leadsByStatus: { status: string; count: number }[];
  agents: {
    id: string;
    name: string;
    conversations: number;
    messages: number;
    escalationRate: number;
    leadRate: number;
    coverage: number;
  }[];
  usage: UsageSummary;
  /** Visitor CSAT on AI replies (rating applied within the selected range). */
  csat?: { up: number; down: number; total: number; scorePct: number | null };
  /** Top question themes — most frequent tokens across visitor messages in range. */
  topics?: { token: string; count: number }[];
  /** Conversations that never got an answer: escalated or still open in range. */
  unanswered?: { escalations: number; unresolved: number };
  /**
   * Product journey funnel (ISSUE-110 phase 7) — org-scoped, lifetime (not
   * range-scoped): which onboarding/growth steps this workspace has reached.
   * Each entry is the funnel event's first occurrence timestamp, null = not
   * reached yet. signup_completed is the entry step (single-step registration).
   */
  journey?: {
    signupCompleted: string | null;
    firstSourceAdded: string | null;
    firstGroundedAnswer: string | null;
    agentPublished: string | null;
    firstLiveConversation: string | null;
    upgradeCompleted: string | null;
  };
  /**
   * ISSUE-123 — first-response latency. Cohort = conversations created in
   * range (non-PLAYGROUND); per conversation, first VISITOR message → first
   * AI-or-staff reply strictly AFTER it (the AI greeting that opens a widget
   * thread precedes the question and never counts). Nulls when no
   * conversation in the cohort got a reply yet (honest-empty law).
   */
  responseTime?: {
    avgSeconds: number | null;
    medianSeconds: number | null;
    measured: number;
  };
  /**
   * ISSUE-123 — retrieval-quality signal: AI answers in range whose persisted
   * meta carries a non-empty citations array. ratePct is null at zero answers.
   * The ungrounded counter is the input ISSUE-125 (knowledge-gap mining)
   * builds on; this field ships only the aggregate.
   */
  groundedAnswers?: {
    total: number;
    grounded: number;
    ungrounded: number;
    ratePct: number | null;
  };
  /** ISSUE-123 — appointment lifecycle funnel, zero-filled in funnel order. */
  appointmentsByStatus?: { status: string; count: number }[];
  /**
   * ISSUE-123 — per-member activity. replies = customer-visible staff
   * messages (senderType AGENT, NOTE excluded) in range; conversations =
   * distinct threads they replied in; assignedOpen = point-in-time workload
   * (not-RESOLVED threads currently assigned), NOT range-scoped.
   */
  staff?: {
    userId: string;
    name: string;
    role: string;
    replies: number;
    conversations: number;
    assignedOpen: number;
  }[];
  /**
   * ISSUE-125 — knowledge-gap mining: visitor questions the knowledge base
   * failed to answer, ranked by frequency. Signals: ESCALATED = the model
   * declared INSUFFICIENT_INFO (meta.escalationReason); UNGROUNDED = a
   * delivered AI answer with empty/absent meta.citations. Questions are
   * grouped under the shared Arabic-normalization law (rag.normalizeArabic)
   * so orthographic variants merge. `capped` = the 1000-row candidate scan
   * bound was hit (items still rank the most recent signals).
   */
  knowledgeGaps?: {
    items: {
      question: string;
      count: number;
      escalated: number;
      ungrounded: number;
      lastAskedAt: string;
      conversationId: string;
    }[];
    capped: boolean;
  };
}

export interface TeamMemberDTO {
  id: string;
  userId: string;
  name: string;
  email: string;
  role: Role;
  createdAt: string;
}

export interface InviteDTO {
  id: string;
  email: string;
  role: Role;
  status: string;
  /** Display prefix only — raw tokens never leave the server (hash-at-rest). */
  tokenPrefix: string;
  createdAt: string;
  /** ISO expiry of the invite link; null = never expires. */
  expiresAt: string | null;
  /** Server-computed convenience flag (expiresAt in the past). */
  expired: boolean;
}

export interface ChannelDTO {
  id: string;
  channelType: "WEBSITE" | "WHATSAPP";
  status: "CONNECTED" | "PENDING" | "DISCONNECTED" | "ERROR";
  displayName?: string | null;
  config: Record<string, unknown>;
  sandbox: boolean;
  connectedAt?: string | null;
}

export interface AuditDTO {
  id: string;
  actorType: string;
  actorRef?: string | null;
  action: string;
  resourceRef?: string | null;
  metadata?: Record<string, unknown> | null;
  occurredAt: string;
}

export const API_ERROR_CODES = {
  UNAUTHORIZED: "UNAUTHORIZED",
  FORBIDDEN: "FORBIDDEN",
  NOT_FOUND: "NOT_FOUND",
  VALIDATION: "VALIDATION",
  RATE_LIMIT: "RATE_LIMIT",
  TWO_FA_REQUIRED: "TWO_FA_REQUIRED",
  QUOTA: "QUOTA_EXCEEDED",
  CONFLICT: "CONFLICT",
  INTERNAL: "INTERNAL",
  EXTERNAL: "EXTERNAL_DEPENDENCY",
} as const;

/**
 * Turn-level SSE error codes emitted by the chat engine (and mirrored by the
 * client streamChat NETWORK fallback). Clients branch/localize on these —
 * keep in sync with src/lib/server/chat-engine.ts + ai.ts.
 */
export const SSE_ERROR_CODES = {
  NOT_FOUND: "NOT_FOUND",
  AGENT_PAUSED: "AGENT_PAUSED",
  AGENT_ARCHIVED: "AGENT_ARCHIVED",
  QUOTA_EXCEEDED: "QUOTA_EXCEEDED",
  HUMAN_HANDLING: "HUMAN_HANDLING",
  AI_PROVIDER: "AI_PROVIDER",
  AI_EMPTY: "AI_EMPTY",
  NETWORK: "NETWORK",
  INTERNAL: "INTERNAL",
} as const;
export type SseErrorCode = (typeof SSE_ERROR_CODES)[keyof typeof SSE_ERROR_CODES];

export interface ApiError {
  code: string;
  message: string;
  details?: unknown;
}
