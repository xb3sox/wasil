import "server-only";
import { parseJson } from "./json";
import { LABEL_COLORS } from "@/lib/types";
import type {
  ApiKey, AppointmentRequest, AuditEvent, ChannelConnection, Conversation, ConversationLabel, Label, Message,
  Invite, KnowledgeSource, Lead, Membership, Notification, Organization, UsageRecord, User,
  WebhookEndpoint,
} from "@prisma/client";
import { parseBusinessHours } from "./business-hours";
import type {
  AgentActions, BusinessHoursConfig, AgentDTO, AgentPurpose, AgentStatus, ApiKeyDTO, AppointmentDTO, AuditDTO,
  ChannelDTO, ConversationDTO, KnowledgeSourceDTO, LabelColor, LabelDTO, LeadDTO, MessageDTO, NotificationDTO, ResponseLength, Role, Tone,
  UsageRecordDTO, WebhookEndpointDTO, WidgetConfig, TeamMemberDTO,
} from "@/lib/types";
type PrismaAgent = {
  id: string; orgId: string; publicId: string; name: string; description: string | null;
  purpose: string; status: string; defaultLanguage: string; tone: string; responseLength: string;
  greeting: string | null; instructions: string | null; escalationRules: string | null;
  model: string; temperature: number; dataCapture: string; actions: string; widgetConfig: string;
  allowedOrigins: string; usageLimitMessages: number | null; businessHours: string; version: number; createdAt: Date; updatedAt: Date;
};

export function toAgentDTO(a: PrismaAgent): AgentDTO {
  return {
    id: a.id, orgId: a.orgId, publicId: a.publicId, name: a.name, description: a.description,
    purpose: a.purpose as AgentPurpose, status: a.status as AgentStatus, defaultLanguage: a.defaultLanguage,
    tone: a.tone as Tone, responseLength: a.responseLength as ResponseLength, greeting: a.greeting,
    instructions: a.instructions, escalationRules: a.escalationRules, model: a.model,
    temperature: a.temperature,
    dataCapture: parseJson<Record<string, unknown>>(a.dataCapture, {}),
    actions: parseJson<AgentActions>(a.actions, {}),
    // ISSUE-127 C3 — the preChat sub-object rides the same additive parse
    // (WidgetConfig.preChat); absent rows degrade to the PII-free default.
    widgetConfig: parseJson<WidgetConfig>(a.widgetConfig, {}),
    allowedOrigins: parseJson<string[]>(a.allowedOrigins, []),
    usageLimitMessages: a.usageLimitMessages,
    // ISSUE-127 C2: "{}" (schema default) and corrupted rows degrade to the
    // always-on config — parseBusinessHours only accepts the strict shape.
    businessHours: (parseBusinessHours(a.businessHours) ?? { enabled: false, days: {} }) satisfies BusinessHoursConfig,
    version: a.version,
    createdAt: a.createdAt.toISOString(), updatedAt: a.updatedAt.toISOString(),
  };
}

export function toKnowledgeDTO(k: KnowledgeSource & { _count?: { chunks: number } }): KnowledgeSourceDTO {
  return {
    id: k.id, orgId: k.orgId, agentId: k.agentId, type: k.type as KnowledgeSourceDTO["type"],
    title: k.title, location: k.location, status: k.status as KnowledgeSourceDTO["status"],
    error: k.error, sizeBytes: k.sizeBytes, charCount: k.charCount, language: k.language,
    chunkCount: k._count?.chunks, lastProcessedAt: k.lastProcessedAt?.toISOString() ?? null,
    createdAt: k.createdAt.toISOString(),
  };
}

export function toMessageDTO(m: Message): MessageDTO {
  return {
    id: m.id, conversationId: m.conversationId, senderType: m.senderType as MessageDTO["senderType"],
    senderRef: m.senderRef, content: m.content, deliveryStatus: m.deliveryStatus,
    meta: parseJson(m.meta, null), createdAt: m.createdAt.toISOString(),
    rating: (m.rating as "UP" | "DOWN" | null) ?? null,
    ratingNote: m.ratingNote,
  };
}

export function toNotificationDTO(n: Notification): NotificationDTO {
  return {
    id: n.id, type: n.type as NotificationDTO["type"], title: n.title, body: n.body,
    resourceRef: n.resourceRef, read: n.readAt != null, createdAt: n.createdAt.toISOString(),
  };
}

export function toApiKeyDTO(k: ApiKey): ApiKeyDTO {
  return {
    id: k.id, name: k.name, prefix: k.prefix,
    lastUsedAt: k.lastUsedAt?.toISOString() ?? null,
    revokedAt: k.revokedAt?.toISOString() ?? null,
    createdAt: k.createdAt.toISOString(),
  };
}

export function toWebhookDTO(w: WebhookEndpoint): WebhookEndpointDTO {
  return {
    id: w.id, url: w.url, description: w.description,
    events: parseJson<string[]>(w.events, []), active: w.active,
    lastStatus: w.lastStatus, lastDeliveryAt: w.lastDeliveryAt?.toISOString() ?? null,
    failCount: w.failCount, createdAt: w.createdAt.toISOString(),
  };
}

type PrismaConversation = Conversation & {
  agent?: { name: string } | null;
  contact?: { id: string; name: string | null; phone: string | null; email: string | null } | null;
  assignedTo?: { id: string; name: string } | null;
  labels?: (ConversationLabel & { label: Label })[];
  messages?: { content: string }[];
  _count?: { messages: number };
};

export function toConversationDTO(c: PrismaConversation): ConversationDTO {
  const last = c.messages?.[c.messages.length - 1];
  return {
    id: c.id, orgId: c.orgId, agentId: c.agentId, agentName: c.agent?.name,
    contactId: c.contactId, contactName: c.contact?.name ?? null,
    contactPhone: c.contact?.phone ?? null, contactEmail: c.contact?.email ?? null,
    channel: c.channel as ConversationDTO["channel"], status: c.status as ConversationDTO["status"],
    handlingMode: c.handlingMode as ConversationDTO["handlingMode"],
    // Rows created before ISSUE-122 carry NULL priority — degrade to NORMAL.
    priority: (c.priority as ConversationDTO["priority"]) ?? "NORMAL",
    assignedUserId: c.assignedUserId, assignedUserName: c.assignedTo?.name ?? null,
    visitorId: c.visitorId, escalationReason: c.escalationReason, title: c.title,
    labels: (c.labels ?? []).map((j) => toLabelDTO(j.label)),
    // Handoff summary + ISO-serialized timestamp — the inbox renders instant
    // context for staff who just took over (or opened) the thread.
    aiSummary: c.aiSummary, aiSummaryAt: c.aiSummaryAt?.toISOString() ?? null,
    lastMessagePreview: last ? last.content.slice(0, 140) : null,
    lastMessageAt: c.lastMessageAt.toISOString(),
    messageCount: c._count?.messages, createdAt: c.createdAt.toISOString(),
    // ISSUE-127 C2 — pinned-first list ordering needs the flag on the DTO.
    pinned: c.pinned,
    // ISSUE-127 C3 — unread badge: every caller loads full rows (include,
    // never field-selects), so the column is always present.
    unreadCount: c.unreadCount,
  };
}

export function toLabelDTO(l: Label): LabelDTO {
  return {
    id: l.id, name: l.name,
    // Unknown/legacy color keys degrade to primary instead of rendering an
    // empty var() (a deleted token key would otherwise paint invisible chips).
    color: (LABEL_COLORS as readonly string[]).includes(l.color) ? (l.color as LabelColor) : "primary",
    createdAt: l.createdAt.toISOString(),
  };
}

export function toLeadDTO(l: Lead & { assignedTo?: { name: string } | null }): LeadDTO {
  return {
    id: l.id, orgId: l.orgId, contactId: l.contactId, conversationId: l.conversationId,
    name: l.name, phone: l.phone, email: l.email, interest: l.interest,
    status: l.status as LeadDTO["status"], assignedUserId: l.assignedUserId,
    assignedUserName: l.assignedTo?.name ?? null, notes: l.notes, source: l.source,
    createdAt: l.createdAt.toISOString(), updatedAt: l.updatedAt.toISOString(),
  };
}

export function toAppointmentDTO(a: AppointmentRequest & { contact?: { name: string | null } | null }): AppointmentDTO {
  return {
    id: a.id, orgId: a.orgId, contactId: a.contactId, conversationId: a.conversationId,
    contactName: a.contact?.name ?? null, service: a.service, preferredDate: a.preferredDate,
    preferredTime: a.preferredTime, timezone: a.timezone, status: a.status as AppointmentDTO["status"],
    notes: a.notes, createdAt: a.createdAt.toISOString(),
  };
}

export function toUsageRecordDTO(u: UsageRecord & { agent?: { name: string } | null }): UsageRecordDTO {
  return {
    id: u.id, agentId: u.agentId, agentName: u.agent?.name ?? null, operation: u.operation,
    model: u.model, inputTokens: u.inputTokens, outputTokens: u.outputTokens,
    providerCost: u.providerCost, billableUnits: u.billableUnits, createdAt: u.createdAt.toISOString(),
  };
}

export function toChannelDTO(c: ChannelConnection): ChannelDTO {
  return {
    id: c.id, channelType: c.channelType as ChannelDTO["channelType"],
    status: c.status as ChannelDTO["status"], displayName: c.displayName,
    config: parseJson<Record<string, unknown>>(c.config, {}), sandbox: c.sandbox,
    connectedAt: c.connectedAt?.toISOString() ?? null,
  };
}

export function toMemberDTO(m: Membership & { user: User }): TeamMemberDTO {
  return {
    id: m.id, userId: m.userId, name: m.user.name, email: m.user.email,
    role: m.role as Role, createdAt: m.createdAt.toISOString(),
  };
}

export function toInviteDTO(i: Invite): {
  id: string;
  email: string;
  role: Role;
  status: string;
  /** Display prefix only — the raw token never leaves the server (hash-at-rest). */
  tokenPrefix: string;
  createdAt: string;
  expiresAt: string | null;
  expired: boolean;
} {
  return {
    id: i.id, email: i.email, role: i.role as Role, status: i.status, tokenPrefix: i.tokenPrefix,
    createdAt: i.createdAt.toISOString(),
    // Expiry surfaced to the team UI: a 7-day-old link is dead even while its
    // row is still PENDING (register rejects acceptance with the same rule).
    expiresAt: i.expiresAt?.toISOString() ?? null,
    expired: i.status === "PENDING" && !!i.expiresAt && i.expiresAt.getTime() < Date.now(),
  };
}

export function toAuditDTO(a: AuditEvent): AuditDTO {
  return {
    id: a.id, actorType: a.actorType, actorRef: a.actorRef, action: a.action,
    resourceRef: a.resourceRef, metadata: parseJson(a.metadata, null), occurredAt: a.occurredAt.toISOString(),
  };
}

export function toOrgDTO(o: Organization): import("@/lib/types").OrgDTO {
  return {
    id: o.id, name: o.name, slug: o.slug, industry: o.industry, website: o.website,
    description: o.description, plan: o.plan as import("@/lib/types").PlanId,
    planActivatedAt: o.planActivatedAt?.toISOString() ?? null, locale: o.locale,
    timezone: o.timezone, currency: o.currency, dataRetentionDays: o.dataRetentionDays,
    onboardingDismissed: o.onboardingDismissed, isDemo: o.isDemo, createdAt: o.createdAt.toISOString(),
  };
}
