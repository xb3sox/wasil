import "server-only";
import { db } from "@/lib/db";
import { logError } from "./logger";

export async function audit(data: {
  orgId?: string | null;
  actorType?: "USER" | "SYSTEM";
  actorRef?: string | null;
  action: string;
  resourceRef?: string | null;
  metadata?: Record<string, unknown>;
}) {
  try {
    await db.auditEvent.create({
      data: {
        orgId: data.orgId ?? null,
        actorType: data.actorType ?? "USER",
        actorRef: data.actorRef ?? null,
        action: data.action,
        resourceRef: data.resourceRef ?? null,
        metadata: data.metadata ? JSON.stringify(data.metadata) : null,
      },
    });
  } catch (e) {
    logError("[audit] failed to record", { action: data.action, err: e });
  }
}

export const AUDIT_ACTIONS = {
  AGENT_CREATE: "agent.create",
  AGENT_UPDATE: "agent.update",
  AGENT_PUBLISH: "agent.publish",
  AGENT_PAUSE: "agent.pause",
  AGENT_RESUME: "agent.resume",
  AGENT_ARCHIVE: "agent.archive",
  AGENT_DELETE: "agent.delete",
  AGENT_DUPLICATE: "agent.duplicate",
  AGENT_ROLLBACK: "agent.rollback",
  KNOWLEDGE_ADD: "knowledge.add",
  KNOWLEDGE_DELETE: "knowledge.delete",
  KNOWLEDGE_REPROCESS: "knowledge.reprocess",
  CONVERSATION_TAKEOVER: "conversation.takeover",
  CONVERSATION_RESUME_AI: "conversation.resume_ai",
  CONVERSATION_RESOLVE: "conversation.resolve",
  CONVERSATION_ASSIGN: "conversation.assign",
  CONVERSATION_RATE: "conversation.rate",
  // ISSUE-122 inbox collaboration v1
  CONVERSATION_PRIORITY_SET: "conversation.priority_set",
  CONVERSATION_LABELS_SET: "conversation.labels_set",
  LABEL_CREATE: "label.create",
  LABEL_UPDATE: "label.update",
  LABEL_DELETE: "label.delete",
  LEAD_CREATE: "lead.create",
  LEAD_UPDATE: "lead.update",
  LEAD_DELETE: "lead.delete",
  APPOINTMENT_CREATE: "appointment.create",
  APPOINTMENT_UPDATE: "appointment.update",
  TEAM_INVITE: "team.invite",
  TEAM_ACCEPT: "team.accept",
  TEAM_REVOKE: "team.revoke",
  TEAM_ROLE_CHANGE: "team.role_change",
  TEAM_OWNERSHIP_TRANSFER: "team.ownership_transfer",
  TEAM_REMOVE: "team.remove",
  PLAN_CHANGE: "billing.plan_change",
  CHANNEL_CONNECT: "channel.connect",
  CHANNEL_DISCONNECT: "channel.disconnect",
  DATA_EXPORT: "data.export",
  DATA_DELETE: "data.delete",
  ORG_UPDATE: "org.update",
  // Account-level sensitive mutations (OBS-2): compliance trail for auth
  // boundaries. orgId is null for account events (login/password/2FA/
  // sessions) — they belong to the user, not a workspace; ORG_SWITCH is
  // org-scoped.
  AUTH_LOGIN: "auth.login",
  AUTH_LOGIN_FAILED: "auth.login_failed",
  AUTH_PASSWORD_CHANGE: "auth.password_change",
  AUTH_2FA_TOGGLE: "auth.2fa_toggle",
  AUTH_SESSION_REVOKE: "auth.session_revoke",
  ORG_SWITCH: "org.switch",
} as const;
