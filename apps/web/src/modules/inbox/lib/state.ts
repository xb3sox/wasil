/**
 * Pure inbox UI rules. The action table mirrors the handoff state machine in
 * `packages/api/src/modules/escalation/handoff.ts` (plus the inbox-only
 * narrowing in `inbox/service.ts`): the server stays the authority, this only
 * decides which buttons are enabled.
 */
export type ConversationStatus =
  | "active"
  | "waiting"
  | "human_handling"
  | "escalated"
  | "closed";

export const INBOX_VIEWS = [
  "open",
  "mine",
  "unassigned",
  "waiting",
  "closed",
] as const;
export type InboxView = (typeof INBOX_VIEWS)[number];

export type HandlingState = "ai" | "waiting" | "human" | "external" | "closed";

export function handlingStateOf(status: ConversationStatus): HandlingState {
  switch (status) {
    case "active":
      return "ai";
    case "waiting":
      return "waiting";
    case "human_handling":
      return "human";
    case "escalated":
      return "external";
    case "closed":
      return "closed";
  }
}

export interface ConversationActions {
  takeover: boolean;
  resumeAi: boolean;
  resolve: boolean;
  reopen: boolean;
}

export function actionsFor(status: ConversationStatus): ConversationActions {
  return {
    takeover: status === "active" || status === "waiting",
    resumeAi: status === "waiting" || status === "human_handling",
    resolve:
      status === "active" ||
      status === "waiting" ||
      status === "human_handling",
    reopen: status === "closed",
  };
}

export type ReplyAccess =
  /** Staff may reply now. */
  | "allowed"
  /** Replying takes the conversation over first (waiting for a human). */
  | "takeover"
  /** AI answers; take over before replying. */
  | "blocked_ai"
  | "blocked_closed"
  | "blocked_external";

export function replyAccessFor(status: ConversationStatus): ReplyAccess {
  switch (status) {
    case "human_handling":
      return "allowed";
    case "waiting":
      return "takeover";
    case "active":
      return "blocked_ai";
    case "closed":
      return "blocked_closed";
    case "escalated":
      return "blocked_external";
  }
}

/** Contact name, then email, phone, thread title, and finally a fallback. */
export function contactLabel(
  conversation: {
    contact: {
      name: string | null;
      email: string | null;
      phone: string | null;
    } | null;
    title: string | null;
  },
  fallback: string,
): string {
  const c = conversation.contact;
  return (
    c?.name?.trim() ||
    c?.email?.trim() ||
    c?.phone?.trim() ||
    conversation.title?.trim() ||
    fallback
  );
}

export type InboxErrorKey =
  | "errorForbidden"
  | "errorConflict"
  | "errorNotHumanHandled"
  | "errorNotFound"
  | "errorInvalidAssignee"
  | "errorGeneric";

/** Maps an API failure to a translation key in the `inbox.*` namespace. */
export function errorKeyFor(error: {
  status?: number;
  code?: string;
}): InboxErrorKey {
  if (error.code === "conversation.not_human_handled") {
    return "errorNotHumanHandled";
  }
  if (error.code === "inbox.invalid_assignee") return "errorInvalidAssignee";
  switch (error.status) {
    case 403:
      return "errorForbidden";
    case 404:
      return "errorNotFound";
    case 409:
      return "errorConflict";
    default:
      return "errorGeneric";
  }
}

export type SystemEventKey =
  | "handoff"
  | "external"
  | "takeover"
  | "resumeAi"
  | "resolve"
  | "reopen"
  | "reopenStaff";

/** System events are stored in English by the API; localize the known ones. */
const SYSTEM_EVENTS: Record<string, SystemEventKey> = {
  "Handoff requested: waiting for a teammate. AI replies paused.": "handoff",
  "Handed off to the external support inbox. AI replies paused.": "external",
  "A teammate took over the conversation. AI replies paused.": "takeover",
  "AI replies resumed.": "resumeAi",
  "Conversation resolved.": "resolve",
  "Conversation reopened by a new visitor message. AI replies resumed.":
    "reopen",
  "Conversation reopened by a teammate. AI replies resumed.": "reopenStaff",
};

/**
 * Older staff reopens were stored with the visitor-reopen text, but they carry
 * the staff user in `senderRef` (visitor reopens have none), so that is what
 * tells them apart.
 */
export function systemEventKey(
  content: string,
  senderRef: string | null,
): SystemEventKey | undefined {
  const key = SYSTEM_EVENTS[content];
  return key === "reopen" && senderRef ? "reopenStaff" : key;
}
