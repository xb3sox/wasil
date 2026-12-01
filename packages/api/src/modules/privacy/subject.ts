/**
 * PDPL data-subject requests (issue #76, slice 1): export and erase what
 * one workspace holds about one person: the records the owner picks from a
 * lookup by email, phone, contact id or conversation id, and what those
 * records own (see `SubjectSelection`).
 *
 * Every query is scoped by the workspace id from the route. The identifier
 * the owner typed is never written to the audit log, a log line or an error
 * message: audit events carry the lookup TYPE, a random receipt id and row
 * counts only.
 *
 * Erase is a hard delete. Nothing about the subject is anonymised and kept:
 * the tables this touches are operational records, not legal ones. Legal
 * records are left alone on purpose: tax invoices (buyer = the workspace,
 * never a visitor) and the append-only audit log, which records the erase
 * as a new event instead of having rows rewritten.
 */
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import * as z from "zod";

import { and, count, eq, gt, inArray, or, sql } from "@workspace/db";
import {
  appointmentRequest,
  auditEvent,
  contact,
  conversation,
  lead,
  message,
  messageAttachment,
  messageFeedback,
  notification,
  toolInvocation,
  unresolvedInquiry,
  whatsappOptOut,
} from "@workspace/db/schema";
import { db } from "@workspace/db/server";
import { HttpStatusCode } from "@workspace/shared/constants";
import { logger } from "@workspace/shared/logger";
import { generateId, HttpException } from "@workspace/shared/utils";
import { getSignedUrl } from "@workspace/storage/server";

import { deriveServerKey, recordAuditEvent } from "../audit/service";
import { normalizePhone } from "../chat/directives";
import {
  pendingStorageDeletions,
  processStorageDeletions,
  queueStorageDeletions,
} from "./storage-deletion";

import type { AuditTx } from "../audit/service";
import type { Column, SQL } from "@workspace/db";
import type { PgColumn, PgTable } from "drizzle-orm/pg-core";

export const SUBJECT_LOOKUP_TYPES = [
  "email",
  "phone",
  "contactId",
  "conversationId",
] as const;
export type SubjectLookupType = (typeof SUBJECT_LOOKUP_TYPES)[number];

export interface SubjectLookup {
  type: SubjectLookupType;
  value: string;
}

/**
 * Who asks. The request IP and user agent stay out of these audit events:
 * they carry no PII by design (who = actor id; what = type and counts).
 */
export interface PrivacyActor {
  workspaceId: string;
  userId: string;
}

/** Ids of every row that belongs to the subject, in one workspace. */
export interface SubjectScope {
  contactIds: string[];
  conversationIds: string[];
  leadIds: string[];
  appointmentIds: string[];
}

export interface SubjectCounts {
  contacts: number;
  conversations: number;
  messages: number;
  attachments: number;
  leads: number;
  appointments: number;
  feedback: number;
  whatsappOptOuts: number;
  notifications: number;
  toolInvocations: number;
  unresolvedInquiries: number;
}

/** Deletes one stored object; must succeed when the object is already gone. */
export type StoredObjectDeleter = (path: string) => Promise<void>;
/** Short-lived download URL for one stored object. */
export type StoredObjectSigner = (path: string) => Promise<string>;

/** Rows per section per export page (bounds the id lists of one page). */
export const SUBJECT_EXPORT_MAX_MESSAGES = 20_000;
export const SUBJECT_EXPORT_MAX_ROWS = 5_000;
/**
 * Byte budget of one export page (rows as stored; the envelope is tiny).
 * What does not fit continues on the next page.
 */
export const SUBJECT_EXPORT_MAX_BYTES = 25 * 1024 * 1024;
/** Rows per DELETE statement inside the erase transaction. */
const DELETE_CHUNK = 200;
/** Erase retries after a deadlock / serialization failure. */
const ERASE_MAX_ATTEMPTS = 3;
/** An erase confirmation (from preview) is valid this long. */
export const ERASE_CONFIRM_TTL_MS = 15 * 60_000;
/** An export cursor is valid this long after its page. */
export const EXPORT_CURSOR_TTL_MS = 60 * 60_000;

type Executor = typeof db | AuditTx;

// ---------------------------------------------------------------------------
// Identifier normalisation
// ---------------------------------------------------------------------------

export function normalizeSubjectEmail(value: string): string {
  return value.trim().toLowerCase();
}

/**
 * Digit-only forms a phone may take. Stored numbers come in E.164 (`+9665…`,
 * WhatsApp), with a `00` prefix, and as typed in chat (`05…`), so a Saudi
 * local number and its international form match each other. Stored values
 * are compared through `digitsOf`, which applies the same digit rules.
 */
export function phoneDigitCandidates(value: string): string[] {
  const normalized = normalizePhone(value);
  if (!normalized) return [];
  let digits = normalized.replace(/\D/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  const out = new Set([digits]);
  if (/^05\d{8}$/.test(digits)) out.add(`966${digits.slice(1)}`);
  if (/^9665\d{8}$/.test(digits)) out.add(`0${digits.slice(3)}`);
  return [...out];
}

/**
 * A stored phone as ASCII digits, without a leading `00` (see above). Phones
 * are stored as typed, so Arabic-Indic and Persian digits are mapped first.
 */
function digitsOf(column: typeof contact.phone | typeof lead.phone) {
  return sql<string>`regexp_replace(regexp_replace(translate(coalesce(${column}, ''), '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹', '01234567890123456789'), '[^0-9]', '', 'g'), '^00', '')`;
}

// ---------------------------------------------------------------------------
// Resolution
// ---------------------------------------------------------------------------

/** A conversation's handoff email, lower-cased, without the opt-out mark. */
function handoffEmailOf() {
  return sql<
    string | null
  >`nullif(lower(trim(regexp_replace(coalesce(${conversation.escalatedTo}, ''), ':unsubscribed$', ''))), '')`;
}

/**
 * The records an export or erase acts on, picked from the lookup's
 * candidates. One rule decides everything else: from the picked records only
 * foreign keys that point AT them are followed (a picked contact's
 * conversations; leads and appointments on a picked contact or conversation;
 * every row hanging off those conversations). Never an identifier (email,
 * phone, visitor id) and never upward (a lead's conversation, a
 * conversation's contact), so two people sharing a phone or a mailbox are
 * never merged.
 */
export interface SubjectSelection {
  contactIds: string[];
  conversationIds: string[];
  leadIds: string[];
}

export const SUBJECT_CANDIDATE_KINDS = [
  "contact",
  "conversation",
  "lead",
] as const;

/**
 * A record that holds the identifier itself (or, for a matched lead, the
 * conversation it was captured in). Ids and non-identifying facts only: the
 * owner tells people apart in the inbox / leads pages.
 */
export interface SubjectCandidate {
  kind: (typeof SUBJECT_CANDIDATE_KINDS)[number];
  id: string;
  matchedBy:
    | "id"
    | "email"
    | "phone"
    | "handoffEmail"
    | "leadConversation"
    | "leadContact"
    | "conversationContact";
  channel: string | null;
  createdAt: Date;
}

const ID_LOOKUPS: ReadonlySet<SubjectLookupType> = new Set<SubjectLookupType>([
  "contactId",
  "conversationId",
]);

/** The lookup's candidates, workspace-filtered. */
export async function findCandidates(
  exec: Executor,
  workspaceId: string,
  lookup: SubjectLookup,
): Promise<SubjectCandidate[]> {
  const value = lookup.value.trim();
  if (lookup.type === "contactId") {
    const rows = await exec
      .select({
        id: contact.id,
        channel: contact.channel,
        createdAt: contact.createdAt,
      })
      .from(contact)
      .where(and(eq(contact.workspaceId, workspaceId), eq(contact.id, value)));
    return rows.map((row) => ({ kind: "contact", matchedBy: "id", ...row }));
  }
  if (lookup.type === "conversationId") {
    const rows = await exec
      .select({
        id: conversation.id,
        channel: conversation.channel,
        createdAt: conversation.createdAt,
        contactId: conversation.contactId,
      })
      .from(conversation)
      .where(
        and(
          eq(conversation.workspaceId, workspaceId),
          eq(conversation.id, value),
        ),
      );
    const [thread] = rows;
    if (!thread) return [];
    const { contactId: ownerId, ...threadRow } = thread;
    // The thread's contact (and so the visitor's other threads) is offered,
    // never added unasked: the default pick is this thread only.
    const owners = ownerId
      ? await exec
          .select({
            id: contact.id,
            channel: contact.channel,
            createdAt: contact.createdAt,
          })
          .from(contact)
          .where(
            and(eq(contact.workspaceId, workspaceId), eq(contact.id, ownerId)),
          )
      : [];
    return [
      { kind: "conversation", matchedBy: "id", ...threadRow },
      ...owners.map((row) => ({
        kind: "contact" as const,
        matchedBy: "conversationContact" as const,
        ...row,
      })),
    ];
  }

  const isEmail = lookup.type === "email";
  const keys = isEmail
    ? [normalizeSubjectEmail(value)]
    : phoneDigitCandidates(value);
  if (keys.length === 0) return [];
  const matchedBy: SubjectCandidate["matchedBy"] = isEmail ? "email" : "phone";
  const contacts = await exec
    .select({
      id: contact.id,
      channel: contact.channel,
      createdAt: contact.createdAt,
    })
    .from(contact)
    .where(
      and(
        eq(contact.workspaceId, workspaceId),
        isEmail
          ? anyOf(sql`lower(${contact.email})`, keys)
          : anyOf(digitsOf(contact.phone), keys),
      ),
    );
  const leads = await exec
    .select({
      id: lead.id,
      channel: lead.source,
      createdAt: lead.createdAt,
      conversationId: lead.conversationId,
      contactId: lead.contactId,
    })
    .from(lead)
    .where(
      and(
        eq(lead.workspaceId, workspaceId),
        isEmail
          ? anyOf(sql`lower(${lead.email})`, keys)
          : anyOf(digitsOf(lead.phone), keys),
      ),
    );
  const handoffs = isEmail
    ? await exec
        .select({
          id: conversation.id,
          channel: conversation.channel,
          createdAt: conversation.createdAt,
        })
        .from(conversation)
        .where(
          and(
            eq(conversation.workspaceId, workspaceId),
            anyOf(handoffEmailOf(), keys),
          ),
        )
    : [];
  const handoffIds = new Set(handoffs.map((row) => row.id));
  const leadConversationIds = leads
    .map((row) => row.conversationId)
    .filter((id): id is string => id !== null && !handoffIds.has(id));
  const leadConversations =
    leadConversationIds.length > 0
      ? await exec
          .select({
            id: conversation.id,
            channel: conversation.channel,
            createdAt: conversation.createdAt,
          })
          .from(conversation)
          .where(
            and(
              eq(conversation.workspaceId, workspaceId),
              anyOf(conversation.id, leadConversationIds),
            ),
          )
      : [];

  // A matched lead's contact (e.g. a widget visitor who left only a phone):
  // listed so the owner can pick it, never added on their behalf.
  const contactIdsSeen = new Set(contacts.map((row) => row.id));
  const leadContactIds = leads
    .map((row) => row.contactId)
    .filter((id): id is string => id !== null && !contactIdsSeen.has(id));
  const leadContacts =
    leadContactIds.length > 0
      ? await exec
          .select({
            id: contact.id,
            channel: contact.channel,
            createdAt: contact.createdAt,
          })
          .from(contact)
          .where(
            and(
              eq(contact.workspaceId, workspaceId),
              anyOf(contact.id, leadContactIds),
            ),
          )
      : [];

  return [
    ...contacts.map((row) => ({
      kind: "contact" as const,
      matchedBy,
      ...row,
    })),
    ...leadContacts.map((row) => ({
      kind: "contact" as const,
      matchedBy: "leadContact" as const,
      ...row,
    })),
    ...leads.map(({ conversationId: _linked, contactId: _owner, ...row }) => ({
      kind: "lead" as const,
      matchedBy,
      ...row,
    })),
    ...handoffs.map((row) => ({
      kind: "conversation" as const,
      matchedBy: "handoffEmail" as const,
      ...row,
    })),
    ...leadConversations.map((row) => ({
      kind: "conversation" as const,
      matchedBy: "leadConversation" as const,
      ...row,
    })),
  ];
}

function selectionError(code: string, message: string): HttpException {
  return new HttpException(HttpStatusCode.BAD_REQUEST, { code, message });
}

/**
 * The picked records. A lookup by id picks exactly that record. A lookup by
 * email or phone needs an explicit pick among its candidates (none matched:
 * an empty selection); a pick outside them is refused.
 */
export async function resolveSelection(
  exec: Executor,
  workspaceId: string,
  lookup: SubjectLookup,
  picked?: SubjectSelection,
): Promise<{ candidates: SubjectCandidate[]; selection: SubjectSelection }> {
  const candidates = await findCandidates(exec, workspaceId, lookup);
  const of = (kind: SubjectCandidate["kind"]) =>
    candidates.filter((row) => row.kind === kind).map((row) => row.id);
  if (!picked) {
    if (ID_LOOKUPS.has(lookup.type) || candidates.length === 0) {
      // By id: exactly that record (related ones are only offered).
      const exact = candidates.filter((row) => row.matchedBy === "id");
      const pick = (kind: SubjectCandidate["kind"]) =>
        exact.filter((row) => row.kind === kind).map((row) => row.id);
      return {
        candidates,
        selection: {
          contactIds: pick("contact"),
          conversationIds: pick("conversation"),
          leadIds: pick("lead"),
        },
      };
    }
    throw selectionError(
      "privacy.selection_required",
      "Pick which of the matching records belong to this person",
    );
  }
  const allowed = new Set(candidates.map((row) => row.id));
  const ids = [
    ...picked.contactIds,
    ...picked.conversationIds,
    ...picked.leadIds,
  ];
  const kindOk = (list: string[], kind: SubjectCandidate["kind"]) =>
    list.every((id) => of(kind).includes(id));
  if (
    ids.length === 0 ||
    !ids.every((id) => allowed.has(id)) ||
    !kindOk(picked.contactIds, "contact") ||
    !kindOk(picked.conversationIds, "conversation") ||
    !kindOk(picked.leadIds, "lead")
  ) {
    throw selectionError(
      "privacy.selection_invalid",
      "Pick records from this identifier's matches",
    );
  }
  return {
    candidates,
    selection: {
      contactIds: [...new Set(picked.contactIds)],
      conversationIds: [...new Set(picked.conversationIds)],
      leadIds: [...new Set(picked.leadIds)],
    },
  };
}

/**
 * The rows the picked records own, following foreign keys that point at
 * them only (see `SubjectSelection`). With `lock` (erase), the picked
 * conversations and contacts are locked FOR UPDATE (conversations first,
 * the order lead capture and the inbox use), then the contacts' threads are
 * read and locked after the contact locks: a thread created meanwhile is
 * included and no newer one, and no new message, attachment, lead or
 * appointment on these rows, can appear until commit (each insert's FK check
 * needs a KEY SHARE lock).
 */
export async function scopeOf(
  exec: Executor,
  workspaceId: string,
  selection: SubjectSelection,
  options: { lock?: boolean } = {},
): Promise<SubjectScope> {
  const conversationQuery = exec
    .select({ id: conversation.id })
    .from(conversation)
    .where(
      and(
        eq(conversation.workspaceId, workspaceId),
        inIds(conversation.id, selection.conversationIds),
      ),
    );
  const conversations = new Set(
    (options.lock
      ? await conversationQuery.for("update")
      : await conversationQuery
    ).map((row) => row.id),
  );
  const contactQuery = exec
    .select({ id: contact.id })
    .from(contact)
    .where(
      and(
        eq(contact.workspaceId, workspaceId),
        inIds(contact.id, selection.contactIds),
      ),
    );
  const contacts = (
    options.lock ? await contactQuery.for("update") : await contactQuery
  ).map((row) => row.id);
  if (contacts.length > 0) {
    const threadQuery = exec
      .select({ id: conversation.id })
      .from(conversation)
      .where(
        and(
          eq(conversation.workspaceId, workspaceId),
          anyOf(conversation.contactId, contacts),
        ),
      );
    const threads = options.lock
      ? await threadQuery.for("update")
      : await threadQuery;
    for (const row of threads) conversations.add(row.id);
  }
  const leads = await exec
    .select({ id: lead.id })
    .from(lead)
    .where(
      and(
        eq(lead.workspaceId, workspaceId),
        or(
          inIds(lead.id, selection.leadIds),
          inIds(lead.contactId, contacts),
          inIds(lead.conversationId, [...conversations]),
        ),
      ),
    );
  const appointments = await exec
    .select({ id: appointmentRequest.id })
    .from(appointmentRequest)
    .where(
      and(
        eq(appointmentRequest.workspaceId, workspaceId),
        or(
          inIds(appointmentRequest.contactId, contacts),
          inIds(appointmentRequest.conversationId, [...conversations]),
        ),
      ),
    );
  return {
    contactIds: contacts,
    conversationIds: [...conversations],
    leadIds: leads.map((row) => row.id),
    appointmentIds: appointments.map((row) => row.id),
  };
}

export function isEmptyScope(scope: SubjectScope): boolean {
  return (
    scope.contactIds.length === 0 &&
    scope.conversationIds.length === 0 &&
    scope.leadIds.length === 0 &&
    scope.appointmentIds.length === 0
  );
}

/** Notification deep links point at a conversation, lead or appointment. */
function notificationRefs(scope: SubjectScope): string[] {
  return [...scope.conversationIds, ...scope.leadIds, ...scope.appointmentIds];
}

const none = sql`false`;

/**
 * `column = any($1)` with ONE bound text[] (deduplicated): id sets of any
 * size, never near the bind-parameter limit. Empty = matches nothing.
 */
function anyOf(column: Column | SQL, ids: Iterable<string>): SQL {
  const list = [...new Set(ids)];
  return list.length > 0
    ? sql`${column} = any(${sql.param(list)}::text[])`
    : none;
}

const inIds = (column: Column, ids: string[]): SQL => anyOf(column, ids);

async function countWhere(
  exec: Executor,
  table:
    | typeof message
    | typeof messageAttachment
    | typeof messageFeedback
    | typeof whatsappOptOut
    | typeof notification
    | typeof toolInvocation
    | typeof unresolvedInquiry,
  where: SQL | undefined,
): Promise<number> {
  const [row] = await exec.select({ n: count() }).from(table).where(where);
  return row?.n ?? 0;
}

export async function countSubject(
  exec: Executor,
  workspaceId: string,
  scope: SubjectScope,
): Promise<SubjectCounts> {
  const [
    messages,
    attachments,
    feedback,
    whatsappOptOuts,
    notifications,
    toolInvocations,
    unresolvedInquiries,
  ] = await Promise.all([
    // Messages have no workspace column; their conversations were already
    // resolved inside this workspace.
    countWhere(
      exec,
      message,
      inIds(message.conversationId, scope.conversationIds),
    ),
    countWhere(
      exec,
      messageAttachment,
      and(
        eq(messageAttachment.workspaceId, workspaceId),
        inIds(messageAttachment.conversationId, scope.conversationIds),
      ),
    ),
    countWhere(
      exec,
      messageFeedback,
      and(
        eq(messageFeedback.workspaceId, workspaceId),
        inIds(messageFeedback.conversationId, scope.conversationIds),
      ),
    ),
    countWhere(
      exec,
      whatsappOptOut,
      and(
        eq(whatsappOptOut.workspaceId, workspaceId),
        inIds(whatsappOptOut.contactId, scope.contactIds),
      ),
    ),
    countWhere(
      exec,
      notification,
      and(
        eq(notification.workspaceId, workspaceId),
        inIds(notification.resourceRef, notificationRefs(scope)),
      ),
    ),
    countWhere(
      exec,
      toolInvocation,
      and(
        eq(toolInvocation.workspaceId, workspaceId),
        inIds(toolInvocation.conversationId, scope.conversationIds),
      ),
    ),
    countWhere(
      exec,
      unresolvedInquiry,
      and(
        eq(unresolvedInquiry.workspaceId, workspaceId),
        inIds(unresolvedInquiry.lastConversationId, scope.conversationIds),
      ),
    ),
  ]);

  return {
    contacts: scope.contactIds.length,
    conversations: scope.conversationIds.length,
    messages,
    attachments,
    leads: scope.leadIds.length,
    appointments: scope.appointmentIds.length,
    feedback,
    whatsappOptOuts,
    notifications,
    toolInvocations,
    unresolvedInquiries,
  };
}

// ---------------------------------------------------------------------------
// Preview
// ---------------------------------------------------------------------------

/**
 * What a lookup matches. A lookup by id (or one whose identifier matches
 * nothing) is already a selection; a lookup by email / phone lists its
 * candidates and needs `select` before counts and a confirmation are given.
 */
export async function previewSubject(
  actor: PrivacyActor,
  lookup: SubjectLookup,
  select?: SubjectSelection,
): Promise<{
  found: boolean;
  candidates: SubjectCandidate[];
  /** Null until the owner picked (email / phone lookups). */
  selection: SubjectSelection | null;
  counts: SubjectCounts | null;
  /** Send back to erase (with the same `select`); expires. */
  confirmToken: string | null;
}> {
  const { workspaceId } = actor;
  return db.transaction(
    async (tx) => {
      const candidates = await findCandidates(tx, workspaceId, lookup);
      if (!select && !ID_LOOKUPS.has(lookup.type) && candidates.length > 0) {
        return {
          found: true,
          candidates,
          selection: null,
          counts: null,
          confirmToken: null,
        };
      }
      const { selection } = await resolveSelection(
        tx,
        workspaceId,
        lookup,
        select,
      );
      const scope = await scopeOf(tx, workspaceId, selection);
      return {
        found: candidates.length > 0,
        candidates,
        selection,
        counts: await countSubject(tx, workspaceId, scope),
        confirmToken: signConfirmToken(actor, lookup, selection, scope),
      };
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}

// ---------------------------------------------------------------------------
// Export
// ---------------------------------------------------------------------------

export const SUBJECT_EXPORT_FORMAT = "wasil-subject-export-v1";

async function signStoredObject(path: string): Promise<string> {
  const { url } = await getSignedUrl({ path });
  return url;
}

/** Export sections, in page order: personal records first, bulk last. */
export const SUBJECT_EXPORT_SECTIONS = [
  "contacts",
  "leads",
  "appointments",
  "whatsappOptOuts",
  "conversations",
  "feedback",
  "notifications",
  "unresolvedInquiries",
  "attachments",
  "messages",
  "toolInvocations",
] as const satisfies readonly (keyof SubjectCounts)[];

export type ExportSection = (typeof SUBJECT_EXPORT_SECTIONS)[number];

/**
 * What an export cursor carries. It travels as an opaque, HMAC-signed token
 * (the client cannot edit positions or mark sections done). `scope` and
 * `fingerprint` bind it to the records the first page saw: any added or
 * removed row in any section refuses the continuation (409), never skips.
 * `after` holds, per unfinished section, the last row id sent (null = from
 * the start); a section missing from `after` is complete.
 */
interface ExportCursorPayload {
  v: 2;
  workspaceId: string;
  actorId: string;
  lookupType: SubjectLookupType;
  /** The picked records (a different pick never continues this export). */
  selection: string;
  /** Expiry, epoch ms. */
  exp: number;
  scope: string;
  fingerprint: string;
  after: Partial<Record<ExportSection, string | null>>;
}

const CURSOR_KEY_SALT = "wasil-export-cursor";
const CURSOR_KEY_INFO = "wasil-export-cursor-hmac-sha256-v1";
let cursorKey: Buffer | null = null;

function cursorMac(body: string): Buffer {
  cursorKey ??= deriveServerKey(CURSOR_KEY_SALT, CURSOR_KEY_INFO);
  return createHmac("sha256", cursorKey).update(body).digest();
}

/** An opaque server-issued token: base64url(JSON).HMAC. */
function signToken(payload: object): string {
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${body}.${cursorMac(body).toString("base64url")}`;
}

/** The token's JSON payload, or null if it was not issued by this server. */
function verifyToken(token: string): unknown {
  const [body, mac, extra] = token.split(".");
  if (!body || !mac || extra !== undefined) return null;
  const expected = cursorMac(body);
  const given = Buffer.from(mac, "base64url");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return null;
  }
  try {
    return JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
  } catch {
    return null;
  }
}

const signCursor = (payload: ExportCursorPayload): string => signToken(payload);

const cursorPayloadSchema = z.object({
  v: z.literal(2),
  workspaceId: z.string(),
  actorId: z.string(),
  lookupType: z.enum(SUBJECT_LOOKUP_TYPES),
  selection: z.string(),
  exp: z.number(),
  scope: z.string(),
  fingerprint: z.string(),
  after: z.partialRecord(
    z.enum(SUBJECT_EXPORT_SECTIONS),
    z.string().nullable(),
  ),
});

function readCursor(
  token: string,
  actor: PrivacyActor,
  lookupType: SubjectLookupType,
): ExportCursorPayload {
  const invalid = new HttpException(HttpStatusCode.BAD_REQUEST, {
    code: "privacy.export_cursor_invalid",
    message: "This export cursor is not valid; start the export again",
  });
  const result = cursorPayloadSchema.safeParse(verifyToken(token));
  if (
    !result.success ||
    result.data.workspaceId !== actor.workspaceId ||
    result.data.actorId !== actor.userId ||
    result.data.lookupType !== lookupType
  ) {
    throw invalid;
  }
  if (result.data.exp <= Date.now()) {
    throw new HttpException(HttpStatusCode.BAD_REQUEST, {
      code: "privacy.export_cursor_expired",
      message: "This export cursor expired; start the export again",
    });
  }
  return result.data;
}

export interface SubjectExport {
  format: typeof SUBJECT_EXPORT_FORMAT;
  workspaceId: string;
  receiptId: string;
  exportedAt: string;
  lookupType: SubjectLookupType;
  counts: SubjectCounts;
  /**
   * Opaque signed token: send it back as `continueFrom` for the next page.
   * Null = the export is complete.
   */
  next: string | null;
  data: Record<ExportSection, Record<string, unknown>[]>;
}

interface SectionSpec {
  name: ExportSection;
  table: PgTable;
  id: PgColumn;
  columns: Record<string, PgColumn>;
  where: SQL | undefined;
  /** Stable order, ending in the id. */
  order: PgColumn[];
  /** Rows strictly after the anchor row in `order`. */
  after: (anchor: string) => SQL;
  /** Row cap per page (keeps id lists bounded). */
  maxRows: number;
  /** The anchor row must still exist (order is not by id alone). */
  anchorRequired: boolean;
}

/**
 * Count + content hash of every section's full row set: a continuation page
 * whose sections gained, lost or changed any row is refused.
 */
async function sectionsFingerprint(
  tx: Executor,
  specs: SectionSpec[],
): Promise<string> {
  const hash = createHash("sha256");
  for (const spec of specs) {
    const [row] = await tx
      .select({
        n: sql<string>`count(*)::text`,
        // Row content, not just ids: an edit to a delivered row also counts.
        h: sql<string>`coalesce(sum(hashtext(row_to_json(${spec.table})::text)::bigint), 0)::text`,
      })
      .from(spec.table)
      .where(spec.where);
    hash.update(`${spec.name}:${row?.n ?? "0"}:${row?.h ?? "0"}|`);
  }
  return hash.digest("base64url");
}

/** A digest of the resolved scope: continuation pages must match it. */
export function scopeDigest(scope: SubjectScope): string {
  const hash = createHash("sha256");
  for (const ids of [
    scope.contactIds,
    scope.conversationIds,
    scope.leadIds,
    scope.appointmentIds,
  ]) {
    hash.update([...ids].sort().join(","));
    hash.update("|");
  }
  return hash.digest("base64url");
}

/** Digest of picked records (ids only, no personal data). */
function selectionDigest(selection: SubjectSelection): string {
  const hash = createHash("sha256");
  for (const ids of [
    selection.contactIds,
    selection.conversationIds,
    selection.leadIds,
  ]) {
    hash.update([...new Set(ids)].sort().join(","));
    hash.update("|");
  }
  return hash.digest("base64url");
}

const confirmTokenSchema = z.object({
  v: z.literal(2),
  kind: z.literal("erase"),
  workspaceId: z.string(),
  actorId: z.string(),
  lookupType: z.enum(SUBJECT_LOOKUP_TYPES),
  lookup: z.string(),
  digest: z.string(),
  /** The records the picked ones own, as previewed. */
  scope: z.string(),
  nonce: z.string(),
  exp: z.number(),
});

/** Binds a token to the identifier typed (the client knows it anyway). */
function lookupKey(lookup: SubjectLookup): string {
  // Emails compare case-insensitively; ids and phones exactly as typed.
  const value =
    lookup.type === "email"
      ? normalizeSubjectEmail(lookup.value)
      : lookup.value.trim();
  return createHash("sha256")
    .update(`${lookup.type}:${value}`)
    .digest("base64url");
}

/**
 * Issued by preview: this user's confirmation of these exact records for
 * this identifier, valid for `ERASE_CONFIRM_TTL_MS`, unique per preview.
 */
function signConfirmToken(
  actor: PrivacyActor,
  lookup: SubjectLookup,
  selection: SubjectSelection,
  scope: SubjectScope,
): string {
  return signToken({
    v: 2,
    kind: "erase",
    workspaceId: actor.workspaceId,
    actorId: actor.userId,
    lookupType: lookup.type,
    lookup: lookupKey(lookup),
    digest: selectionDigest(selection),
    scope: scopeDigest(scope),
    nonce: generateId(),
    exp: Date.now() + ERASE_CONFIRM_TTL_MS,
  });
}

function readConfirmToken(
  token: string,
  actor: PrivacyActor,
  lookup: SubjectLookup,
): { digest: string; scope: string; key: string } {
  const result = confirmTokenSchema.safeParse(verifyToken(token));
  if (
    !result.success ||
    result.data.workspaceId !== actor.workspaceId ||
    result.data.actorId !== actor.userId ||
    result.data.lookupType !== lookup.type ||
    result.data.lookup !== lookupKey(lookup)
  ) {
    throw new HttpException(HttpStatusCode.BAD_REQUEST, {
      code: "privacy.confirm_token_invalid",
      message: "This confirmation is not valid; preview again",
    });
  }
  // Expired: refused, even for fetching an erase it already committed (the
  // receipt is in the audit log).
  if (result.data.exp <= Date.now()) {
    throw new HttpException(HttpStatusCode.BAD_REQUEST, {
      code: "privacy.confirm_token_expired",
      message: "This confirmation expired; preview again",
    });
  }
  // One confirmation = one preview (nonce) of these records: the key for
  // replay and the commit lock. Keyed with the server secret, since the
  // audit log stores it.
  const key = cursorMac(
    `erase-confirm|${result.data.nonce}|${result.data.lookup}|${result.data.digest}`,
  ).toString("base64url");
  return { digest: result.data.digest, scope: result.data.scope, key };
}

function exportChanged(): HttpException {
  return new HttpException(HttpStatusCode.CONFLICT, {
    code: "privacy.export_changed",
    message: "The subject's records changed; start the export again",
  });
}

function sectionSpecs(workspaceId: string, scope: SubjectScope): SectionSpec[] {
  const byId = (
    name: ExportSection,
    table: PgTable,
    id: PgColumn,
    columns: Record<string, PgColumn>,
    where: SQL | undefined,
  ): SectionSpec => ({
    name,
    table,
    id,
    columns,
    where,
    order: [id],
    after: (anchor) => gt(id, anchor),
    maxRows: SUBJECT_EXPORT_MAX_ROWS,
    anchorRequired: false,
  });
  const conversations = scope.conversationIds;
  return [
    byId(
      "contacts",
      contact,
      contact.id,
      {
        id: contact.id,
        name: contact.name,
        email: contact.email,
        phone: contact.phone,
        visitorId: contact.visitorId,
        channel: contact.channel,
        createdAt: contact.createdAt,
        updatedAt: contact.updatedAt,
      },
      and(
        eq(contact.workspaceId, workspaceId),
        inIds(contact.id, scope.contactIds),
      ),
    ),
    byId(
      "leads",
      lead,
      lead.id,
      {
        id: lead.id,
        conversationId: lead.conversationId,
        contactId: lead.contactId,
        name: lead.name,
        email: lead.email,
        phone: lead.phone,
        company: lead.company,
        status: lead.status,
        interest: lead.interest,
        notes: lead.notes,
        source: lead.source,
        metadata: lead.metadata,
        createdAt: lead.createdAt,
        updatedAt: lead.updatedAt,
      },
      and(eq(lead.workspaceId, workspaceId), inIds(lead.id, scope.leadIds)),
    ),
    byId(
      "appointments",
      appointmentRequest,
      appointmentRequest.id,
      {
        id: appointmentRequest.id,
        conversationId: appointmentRequest.conversationId,
        contactId: appointmentRequest.contactId,
        service: appointmentRequest.service,
        requestedAt: appointmentRequest.requestedAt,
        requestedTimeText: appointmentRequest.requestedTimeText,
        timezone: appointmentRequest.timezone,
        notes: appointmentRequest.notes,
        status: appointmentRequest.status,
        confirmedAt: appointmentRequest.confirmedAt,
        createdAt: appointmentRequest.createdAt,
        updatedAt: appointmentRequest.updatedAt,
      },
      and(
        eq(appointmentRequest.workspaceId, workspaceId),
        inIds(appointmentRequest.id, scope.appointmentIds),
      ),
    ),
    byId(
      "whatsappOptOuts",
      whatsappOptOut,
      whatsappOptOut.id,
      {
        id: whatsappOptOut.id,
        connectionId: whatsappOptOut.connectionId,
        contactId: whatsappOptOut.contactId,
        optedOut: whatsappOptOut.optedOut,
        keyword: whatsappOptOut.keyword,
        eventAt: whatsappOptOut.eventAt,
        createdAt: whatsappOptOut.createdAt,
        updatedAt: whatsappOptOut.updatedAt,
      },
      and(
        eq(whatsappOptOut.workspaceId, workspaceId),
        inIds(whatsappOptOut.contactId, scope.contactIds),
      ),
    ),
    byId(
      "conversations",
      conversation,
      conversation.id,
      {
        id: conversation.id,
        agentId: conversation.agentId,
        contactId: conversation.contactId,
        visitorId: conversation.visitorId,
        channel: conversation.channel,
        status: conversation.status,
        handlingMode: conversation.handlingMode,
        title: conversation.title,
        escalationReason: conversation.escalationReason,
        // The visitor's handoff email; a trailing ":unsubscribed" records
        // that they opted out of handoff emails.
        escalatedTo: conversation.escalatedTo,
        aiSummary: conversation.aiSummary,
        csatRating: conversation.csatRating,
        csatAt: conversation.csatAt,
        lastMessageAt: conversation.lastMessageAt,
        createdAt: conversation.createdAt,
      },
      and(
        eq(conversation.workspaceId, workspaceId),
        inIds(conversation.id, conversations),
      ),
    ),
    byId(
      "feedback",
      messageFeedback,
      messageFeedback.id,
      {
        id: messageFeedback.id,
        conversationId: messageFeedback.conversationId,
        messageId: messageFeedback.messageId,
        rating: messageFeedback.rating,
        comment: messageFeedback.comment,
        createdAt: messageFeedback.createdAt,
      },
      and(
        eq(messageFeedback.workspaceId, workspaceId),
        inIds(messageFeedback.conversationId, conversations),
      ),
    ),
    byId(
      "notifications",
      notification,
      notification.id,
      {
        id: notification.id,
        type: notification.type,
        title: notification.title,
        body: notification.body,
        resourceRef: notification.resourceRef,
        createdAt: notification.createdAt,
      },
      and(
        eq(notification.workspaceId, workspaceId),
        inIds(notification.resourceRef, notificationRefs(scope)),
      ),
    ),
    byId(
      "unresolvedInquiries",
      unresolvedInquiry,
      unresolvedInquiry.id,
      {
        id: unresolvedInquiry.id,
        lastConversationId: unresolvedInquiry.lastConversationId,
        sampleQuestion: unresolvedInquiry.sampleQuestion,
        status: unresolvedInquiry.status,
        // A Q&A source staff wrote from this question (may quote it).
        resolvedSourceId: unresolvedInquiry.resolvedSourceId,
        lastSeenAt: unresolvedInquiry.lastSeenAt,
      },
      and(
        eq(unresolvedInquiry.workspaceId, workspaceId),
        inIds(unresolvedInquiry.lastConversationId, conversations),
      ),
    ),
    byId(
      "attachments",
      messageAttachment,
      messageAttachment.id,
      {
        id: messageAttachment.id,
        conversationId: messageAttachment.conversationId,
        messageId: messageAttachment.messageId,
        filename: messageAttachment.filename,
        mimeType: messageAttachment.mimeType,
        sizeBytes: messageAttachment.sizeBytes,
        sha256: messageAttachment.sha256,
        // Signed into a download URL below, never sent as is.
        storagePath: messageAttachment.storagePath,
        visionSummary: messageAttachment.visionSummary,
        createdAt: messageAttachment.createdAt,
      },
      and(
        eq(messageAttachment.workspaceId, workspaceId),
        inIds(messageAttachment.conversationId, conversations),
      ),
    ),
    {
      name: "messages",
      table: message,
      id: message.id,
      columns: {
        id: message.id,
        conversationId: message.conversationId,
        senderType: message.senderType,
        content: message.content,
        deliveryStatus: message.deliveryStatus,
        metadata: message.metadata,
        createdAt: message.createdAt,
      },
      where: inIds(message.conversationId, conversations),
      // Chronological per conversation; the anchor is compared as a row
      // tuple in SQL (no timestamp round trip through JS).
      order: [message.conversationId, message.createdAt, message.id],
      after: (anchor) =>
        sql`(${message.conversationId}, ${message.createdAt}, ${message.id}) > (select a.conversation_id, a.created_at, a.id from message a where a.id = ${anchor})`,
      maxRows: SUBJECT_EXPORT_MAX_MESSAGES,
      anchorRequired: true,
    },
    {
      name: "toolInvocations",
      table: toolInvocation,
      id: toolInvocation.id,
      columns: {
        id: toolInvocation.id,
        conversationId: toolInvocation.conversationId,
        status: toolInvocation.status,
        inputArgs: toolInvocation.inputArgs,
        outputResult: toolInvocation.outputResult,
        createdAt: toolInvocation.createdAt,
      },
      where: and(
        eq(toolInvocation.workspaceId, workspaceId),
        inIds(toolInvocation.conversationId, conversations),
      ),
      order: [toolInvocation.createdAt, toolInvocation.id],
      after: (anchor) =>
        sql`(${toolInvocation.createdAt}, ${toolInvocation.id}) > (select a.created_at, a.id from tool_invocation a where a.id = ${anchor})`,
      maxRows: SUBJECT_EXPORT_MAX_ROWS,
      anchorRequired: true,
    },
  ];
}

/**
 * The leading ids that fit the remaining page budget. `mustTake` keeps the
 * first row even if it alone exceeds the budget (a page must make progress:
 * a record larger than the budget is delivered on a page of its own).
 */
export function idsWithinBudget(
  rows: { id: string; bytes: number | string | null }[],
  budgetBytes: number,
  mustTake = false,
): { ids: string[]; bytes: number } {
  const ids: string[] = [];
  let total = 0;
  for (const row of rows) {
    const bytes = Number(row.bytes ?? 0);
    if (total + bytes > budgetBytes && !(mustTake && ids.length === 0)) break;
    total += bytes;
    ids.push(row.id);
  }
  return { ids, bytes: total };
}

/**
 * One page of everything the workspace holds about the subject, read from
 * one snapshot. Every section is sized in SQL before it is loaded and the
 * page stops at the byte budget; whatever did not fit is resumable through
 * `next` (all sections), so an export is complete exactly when `next` is
 * null. Attachments are a manifest (metadata + short-lived signed URL),
 * never inlined. Returns null when nothing matches.
 */
export async function exportSubject(
  actor: PrivacyActor,
  lookup: SubjectLookup,
  options: {
    select?: SubjectSelection;
    continueFrom?: string;
    signUrl?: StoredObjectSigner;
    budgetBytes?: number;
  } = {},
): Promise<SubjectExport | null> {
  const { workspaceId } = actor;
  const { continueFrom } = options;
  const cursor = continueFrom
    ? readCursor(continueFrom, actor, lookup.type)
    : undefined;
  const signUrl = options.signUrl ?? signStoredObject;
  const budget = options.budgetBytes ?? SUBJECT_EXPORT_MAX_BYTES;

  const page = await db.transaction(
    async (tx) => {
      const { selection } = await resolveSelection(
        tx,
        workspaceId,
        lookup,
        options.select,
      );
      const picked = selectionDigest(selection);
      if (cursor && cursor.selection !== picked) throw exportChanged();
      const scope = await scopeOf(tx, workspaceId, selection);
      if (isEmptyScope(scope)) {
        // Erased between pages: the download is invalid, not "not found".
        if (cursor) throw exportChanged();
        return null;
      }
      const digest = scopeDigest(scope);
      const specs = sectionSpecs(workspaceId, scope);
      const fingerprint = await sectionsFingerprint(tx, specs);
      if (
        cursor &&
        (cursor.scope !== digest || cursor.fingerprint !== fingerprint)
      ) {
        throw exportChanged();
      }
      const counts = await countSubject(tx, workspaceId, scope);

      const data = {} as Record<ExportSection, Record<string, unknown>[]>;
      const after: ExportCursorPayload["after"] = {};
      let remaining = budget;
      let pageEmpty = true;
      for (const spec of specs) {
        data[spec.name] = [];
        if (cursor && !(spec.name in cursor.after)) continue;
        const anchor = cursor?.after[spec.name] ?? null;
        if (anchor && spec.anchorRequired) {
          const [row] = await tx
            .select({ id: spec.id })
            .from(spec.table)
            .where(and(spec.where, eq(spec.id, anchor)));
          if (!row) throw exportChanged();
        }
        if (remaining <= 0) {
          after[spec.name] = anchor;
          continue;
        }
        const sizes = await tx
          .select({
            id: sql<string>`${spec.id}`,
            bytes: sql<number>`octet_length(row_to_json(${spec.table})::text)`,
          })
          .from(spec.table)
          .where(and(spec.where, anchor ? spec.after(anchor) : undefined))
          .orderBy(...spec.order)
          .limit(spec.maxRows + 1);
        const fit = idsWithinBudget(
          sizes.slice(0, spec.maxRows),
          remaining,
          pageEmpty,
        );
        remaining -= fit.bytes;
        if (fit.ids.length > 0) {
          pageEmpty = false;
          data[spec.name] = await tx
            .select(spec.columns)
            .from(spec.table)
            .where(and(spec.where, inIds(spec.id, fit.ids)))
            .orderBy(...spec.order);
        }
        if (fit.ids.length < sizes.length) {
          after[spec.name] = fit.ids.at(-1) ?? anchor;
          // Stop at the first section that did not fit: the next page
          // resumes in order.
          if (fit.ids.length < Math.min(sizes.length, spec.maxRows)) {
            remaining = 0;
          }
        }
      }
      const next =
        Object.keys(after).length > 0
          ? signCursor({
              v: 2,
              workspaceId,
              actorId: actor.userId,
              lookupType: lookup.type,
              selection: picked,
              exp: Date.now() + EXPORT_CURSOR_TTL_MS,
              scope: digest,
              fingerprint,
              after,
            })
          : null;
      return { counts, data, next };
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );

  if (!page) return null;

  const { counts, data, next } = page;
  try {
    data.attachments = await Promise.all(
      data.attachments.map(async ({ storagePath, ...row }) => ({
        ...row,
        downloadUrl:
          typeof storagePath === "string" &&
          isWorkspaceObjectKey(workspaceId, storagePath)
            ? await signUrl(storagePath)
            : null,
      })),
    );
  } catch {
    throw new HttpException(HttpStatusCode.BAD_GATEWAY, {
      code: "privacy.export_sign_failed",
      message: "Could not prepare the attachment downloads; try again",
    });
  }

  const receiptId = generateId();
  await recordAuditEvent({
    workspaceId,
    actorType: "user",
    actorId: actor.userId,
    action: "privacy.subject_exported",
    resourceType: "data_subject",
    resourceId: receiptId,
    diff: {
      lookupType: lookup.type,
      counts: { ...counts },
      continued: continueFrom !== undefined,
      complete: next === null,
      rows: Object.fromEntries(
        SUBJECT_EXPORT_SECTIONS.map((name) => [name, data[name].length]),
      ),
    },
  });

  return {
    format: SUBJECT_EXPORT_FORMAT,
    workspaceId,
    receiptId,
    exportedAt: new Date().toISOString(),
    lookupType: lookup.type,
    counts,
    next,
    data,
  };
}

// ---------------------------------------------------------------------------
// Erase
// ---------------------------------------------------------------------------

/**
 * Attachment keys are `workspaces/<workspace id>/...` (also a CHECK on the
 * table). Defence in depth: a key outside that prefix is never signed or
 * deleted, since it cannot be this workspace's object.
 */
export function isWorkspaceObjectKey(
  workspaceId: string,
  path: string,
): boolean {
  return path.startsWith(`workspaces/${workspaceId}/`);
}

/** Object keys of the workspace's attachment rows on these conversations. */
async function attachmentPaths(
  exec: Executor,
  workspaceId: string,
  conversationIds: string[],
): Promise<string[]> {
  if (conversationIds.length === 0) return [];
  const rows = await exec
    .select({ storagePath: messageAttachment.storagePath })
    .from(messageAttachment)
    .where(
      and(
        eq(messageAttachment.workspaceId, workspaceId),
        anyOf(messageAttachment.conversationId, conversationIds),
      ),
    );
  return rows
    .map((row) => row.storagePath)
    .filter((path) => isWorkspaceObjectKey(workspaceId, path));
}

function chunks<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    out.push(items.slice(i, i + size));
  }
  return out;
}

export interface SubjectEraseResult {
  receiptId: string;
  counts: SubjectCounts;
  /**
   * Knowledge (Q&A) sources staff wrote from this subject's questions. They
   * are workspace content and are NOT deleted; the owner should review them,
   * since they may quote the subject.
   */
  knowledgeSourcesToReview: string[];
  /**
   * Stored files of this erase not deleted yet (storage unreachable or
   * refusing): the worker keeps retrying them. Their rows are already gone.
   */
  filesPending: number;
  /** True when this returns an erase that had already committed. */
  replayed?: boolean;
}

/**
 * Locks (FOR UPDATE) the records an erase may pick: the looked-up record, or
 * the picked ones; conversations, then contacts, then leads.
 */
async function lockPickable(
  tx: AuditTx,
  workspaceId: string,
  lookup: SubjectLookup,
  picked: SubjectSelection | undefined,
): Promise<void> {
  const value = lookup.value.trim();
  if (lookup.type === "email" || lookup.type === "phone") {
    // Every record holding the identifier, locked: a concurrent edit of one
    // either committed already (FOR UPDATE re-checks the match after
    // waiting, and the candidate read below sees the new value) or waits
    // for this erase. Conversations, then contacts, then leads.
    const isEmail = lookup.type === "email";
    const keys = isEmail
      ? [normalizeSubjectEmail(value)]
      : phoneDigitCandidates(value);
    if (keys.length > 0) {
      if (isEmail) {
        await tx
          .select({ id: conversation.id })
          .from(conversation)
          .where(
            and(
              eq(conversation.workspaceId, workspaceId),
              anyOf(handoffEmailOf(), keys),
            ),
          )
          .for("update");
      }
      await tx
        .select({ id: contact.id })
        .from(contact)
        .where(
          and(
            eq(contact.workspaceId, workspaceId),
            isEmail
              ? anyOf(sql`lower(${contact.email})`, keys)
              : anyOf(digitsOf(contact.phone), keys),
          ),
        )
        .for("update");
      await tx
        .select({ id: lead.id })
        .from(lead)
        .where(
          and(
            eq(lead.workspaceId, workspaceId),
            isEmail
              ? anyOf(sql`lower(${lead.email})`, keys)
              : anyOf(digitsOf(lead.phone), keys),
          ),
        )
        .for("update");
    }
  }
  const conversationIds = [
    ...(picked?.conversationIds ?? []),
    ...(lookup.type === "conversationId" ? [value] : []),
  ];
  const contactIds = [
    ...(picked?.contactIds ?? []),
    ...(lookup.type === "contactId" ? [value] : []),
  ];
  if (conversationIds.length > 0) {
    await tx
      .select({ id: conversation.id })
      .from(conversation)
      .where(
        and(
          eq(conversation.workspaceId, workspaceId),
          anyOf(conversation.id, conversationIds),
        ),
      )
      .for("update");
  }
  if (contactIds.length > 0) {
    await tx
      .select({ id: contact.id })
      .from(contact)
      .where(
        and(
          eq(contact.workspaceId, workspaceId),
          anyOf(contact.id, contactIds),
        ),
      )
      .for("update");
  }
  if (picked && picked.leadIds.length > 0) {
    await tx
      .select({ id: lead.id })
      .from(lead)
      .where(
        and(eq(lead.workspaceId, workspaceId), anyOf(lead.id, picked.leadIds)),
      )
      .for("update");
  }
}

/** Postgres deadlock / serialization failure: the transaction can be retried. */
function isRetryableTxError(error: unknown): boolean {
  for (let e: unknown = error; e instanceof Error; e = e.cause) {
    if ("code" in e && (e.code === "40P01" || e.code === "40001")) return true;
  }
  return false;
}

/**
 * Hard-deletes the picked records and everything they own.
 *
 * Database first, files second, nothing irreversible before the commit: ONE
 * transaction locks the records, collects their attachment keys (after the
 * locks, so a racing upload either is included or fails its FK check and
 * removes its own object), queues those keys in `storage_deletion`, deletes
 * the rows and records `privacy.subject_erased`. After the commit the queued
 * objects are deleted; whatever storage refuses stays queued and the worker
 * retries it. A failure before the commit changes nothing at all.
 *
 * Confirmation (the route always passes it): the preview's signed token
 * binds the acting user, the identifier and the exact picked records, and
 * expires. A different scope is refused (409) before anything is deleted.
 * One token commits once: a concurrent or repeated request (lost response)
 * gets the committed result, while the token is valid.
 */
export async function eraseSubject(
  actor: PrivacyActor,
  lookup: SubjectLookup,
  deps: {
    confirmToken?: string;
    select?: SubjectSelection;
    deleteObject?: StoredObjectDeleter;
  } = {},
): Promise<SubjectEraseResult> {
  const { workspaceId } = actor;
  const confirmed = deps.confirmToken
    ? readConfirmToken(deps.confirmToken, actor, lookup)
    : undefined;
  if (confirmed) {
    const done = await previousErase(db, workspaceId, confirmed.key);
    if (done) return { ...done, replayed: true };
  }

  const receiptId = generateId();
  for (let attempt = 1; ; attempt += 1) {
    let committed: {
      result: SubjectEraseResult;
      queued: string[];
    };
    try {
      committed = await db.transaction(async (tx) => {
        if (confirmed) {
          // One confirmation commits once: a concurrent request with the
          // same token waits here, then gets the committed result.
          await tx.execute(
            sql`select pg_advisory_xact_lock(hashtext(${`privacy-erase:${workspaceId}:${confirmed.key}`}))`,
          );
          const done = await previousErase(tx, workspaceId, confirmed.key);
          if (done) return { result: { ...done, replayed: true }, queued: [] };
        }
        // Lock what may be picked before reading the matches: an identifier
        // edited concurrently is then either already visible to the match
        // (and refused) or blocked until this erase commits.
        await lockPickable(tx, workspaceId, lookup, deps.select);
        const { selection } = await resolveSelection(
          tx,
          workspaceId,
          lookup,
          deps.select,
        );
        if (confirmed && selectionDigest(selection) !== confirmed.digest) {
          throw new HttpException(HttpStatusCode.CONFLICT, {
            code: "privacy.scope_changed",
            message:
              "The records differ from the preview; preview again before erasing",
          });
        }
        const scope = await scopeOf(tx, workspaceId, selection, {
          lock: true,
        });
        // The owned records too: a thread, lead or appointment added since
        // the preview needs a fresh preview, never a silent wider erase.
        if (confirmed && scopeDigest(scope) !== confirmed.scope) {
          throw new HttpException(HttpStatusCode.CONFLICT, {
            code: "privacy.scope_changed",
            message:
              "The records changed since the preview; preview again before erasing",
          });
        }
        const paths = await attachmentPaths(
          tx,
          workspaceId,
          scope.conversationIds,
        );
        const counts = await countSubject(tx, workspaceId, scope);
        const queued = await queueStorageDeletions(tx, {
          workspaceId,
          receiptId,
          paths,
        });
        const knowledgeSourcesToReview = await deleteSubjectRows(
          tx,
          workspaceId,
          scope,
        );
        // Last statement: the audit lock is workspace-wide, so hold it for
        // as short a time as possible.
        await recordAuditEvent(
          {
            workspaceId,
            actorType: "user",
            actorId: actor.userId,
            action: "privacy.subject_erased",
            resourceType: "data_subject",
            resourceId: receiptId,
            diff: {
              lookupType: lookup.type,
              counts: { ...counts },
              knowledgeSourcesToReview,
              filesQueued: paths.length,
              confirmKey: confirmed?.key ?? null,
            },
          },
          tx,
        );
        return {
          result: {
            receiptId,
            counts,
            knowledgeSourcesToReview,
            filesPending: paths.length,
          },
          queued,
        };
      });
    } catch (error) {
      if (!isRetryableTxError(error)) throw error;
      if (attempt >= ERASE_MAX_ATTEMPTS) {
        throw new HttpException(HttpStatusCode.CONFLICT, {
          code: "privacy.erase_busy",
          message: "The subject's records are changing; try again",
        });
      }
      continue;
    }

    const { result, queued } = committed;
    if (queued.length > 0) {
      // Best effort now; the worker retries whatever is left.
      await processStorageDeletions(
        { ids: queued },
        { deleteObject: deps.deleteObject },
      ).catch((error: unknown) => {
        logger.warn(
          {
            workspaceId,
            error: error instanceof Error ? error.message : "unknown",
          },
          "privacy erase: queued file deletions left to the worker",
        );
      });
    }
    return {
      ...result,
      filesPending: await pendingStorageDeletions(
        workspaceId,
        result.receiptId,
      ),
    };
  }
}

function eraseResultOf(event: {
  resourceId: string;
  diff: unknown;
}): Omit<SubjectEraseResult, "filesPending"> | null {
  const diff = (event.diff ?? {}) as {
    counts?: SubjectCounts;
    knowledgeSourcesToReview?: string[];
  };
  if (!diff.counts) return null;
  return {
    receiptId: event.resourceId,
    counts: diff.counts,
    knowledgeSourcesToReview: diff.knowledgeSourcesToReview ?? [],
  };
}

/**
 * The committed erase this confirmation already produced, if any (found by
 * the confirmation key in its audit event).
 */
async function previousErase(
  exec: Executor,
  workspaceId: string,
  key: string,
): Promise<SubjectEraseResult | null> {
  const [event] = await exec
    .select({ resourceId: auditEvent.resourceId, diff: auditEvent.diff })
    .from(auditEvent)
    .where(
      and(
        eq(auditEvent.workspaceId, workspaceId),
        eq(auditEvent.action, "privacy.subject_erased"),
        sql`${auditEvent.diff} ->> 'confirmKey' = ${key}`,
      ),
    )
    .orderBy(auditEvent.sequenceNumber)
    .limit(1);
  const done = event ? eraseResultOf(event) : null;
  if (!done) return null;
  return {
    ...done,
    filesPending: await pendingStorageDeletions(workspaceId, done.receiptId),
  };
}

/** A visitor message normalized the way unresolved questions are keyed. */
const normalizedQuestionOf = (content: SQL | Column) =>
  sql`left(regexp_replace(lower(regexp_replace(${content}, '^\\s+|\\s+$', '', 'g')), '\\s+', ' ', 'g'), 500)`;

/**
 * Unresolved questions are aggregates over every visitor of an agent who got
 * no answer to the same (normalized) question; only the latest asker's
 * thread and wording are recorded. Where this person's thread is that
 * latest asker (locked against concurrent upserts): if no visitor outside
 * their conversations ever asked it, the item is deleted; otherwise one
 * occurrence comes off the count and the sample and link move to the
 * latest other asker's message. Earlier occurrences of theirs are not
 * recorded anywhere and stay counted. Returns the Q&A sources staff wrote
 * from these items (kept, reported for review).
 */
async function eraseInquiryOccurrences(
  tx: AuditTx,
  workspaceId: string,
  conversationIds: string[],
): Promise<string[]> {
  if (conversationIds.length === 0) return [];
  const mine = sql.param(conversationIds);
  const rows = await tx
    .select({
      id: unresolvedInquiry.id,
      resolvedSourceId: unresolvedInquiry.resolvedSourceId,
    })
    .from(unresolvedInquiry)
    .where(
      and(
        eq(unresolvedInquiry.workspaceId, workspaceId),
        anyOf(unresolvedInquiry.lastConversationId, conversationIds),
      ),
    )
    .orderBy(unresolvedInquiry.id)
    .for("update");
  const sources: string[] = [];
  for (const row of rows) {
    if (row.resolvedSourceId) sources.push(row.resolvedSourceId);
    const [other] = (await tx.execute(sql`
      WITH asked AS MATERIALIZED (
        SELECT m.id, m.content, m.conversation_id, m.created_at
        FROM unresolved_inquiry ui
        JOIN conversation c ON c.agent_id = ui.agent_id AND c.workspace_id = ui.workspace_id
        JOIN message m ON m.conversation_id = c.id AND m.sender_type = 'visitor'
        WHERE ui.id = ${row.id}
          AND NOT (c.id = any(${mine}::text[]))
          AND ${normalizedQuestionOf(sql`m.content`)} = ui.normalized_question
      )
      SELECT a.content, a.conversation_id AS "conversationId"
      FROM asked a
      -- An asker the item counts: the agent's next reply was a refusal.
      WHERE (
        SELECT r.is_refusal FROM message r
        WHERE r.conversation_id = a.conversation_id
          AND r.sender_type = 'agent'
          AND (r.created_at, r.id) > (a.created_at, a.id)
        ORDER BY r.created_at, r.id
        LIMIT 1
      ) IS TRUE
      ORDER BY a.created_at DESC, a.id DESC
      LIMIT 1
    `)) as unknown as { content: string; conversationId: string }[];
    if (!other) {
      await tx
        .delete(unresolvedInquiry)
        .where(
          and(
            eq(unresolvedInquiry.workspaceId, workspaceId),
            eq(unresolvedInquiry.id, row.id),
          ),
        );
      continue;
    }
    await tx
      .update(unresolvedInquiry)
      .set({
        occurrenceCount: sql`greatest(${unresolvedInquiry.occurrenceCount} - 1, 1)`,
        sampleQuestion: other.content.trim().slice(0, 1000),
        lastConversationId: other.conversationId,
      })
      .where(
        and(
          eq(unresolvedInquiry.workspaceId, workspaceId),
          eq(unresolvedInquiry.id, row.id),
        ),
      );
  }
  return sources;
}

/**
 * Deletes in foreign-key order. Conversation deletes cascade to messages
 * (and so message sources, WhatsApp send jobs and pending outbox emails),
 * attachment rows, feedback, labels, Chatwoot mappings and appointments;
 * contact deletes cascade to WhatsApp opt-in/out records. Rows whose FK is
 * SET NULL (leads, tool invocations, unresolved inquiries, appointments
 * linked by contact only) and un-keyed notification deep links are deleted
 * explicitly first.
 */
async function deleteSubjectRows(
  tx: AuditTx,
  workspaceId: string,
  scope: SubjectScope,
): Promise<string[]> {
  const sourceIds = new Set<string>();
  for (const ids of chunks(scope.conversationIds, DELETE_CHUNK)) {
    await tx
      .delete(toolInvocation)
      .where(
        and(
          eq(toolInvocation.workspaceId, workspaceId),
          inArray(toolInvocation.conversationId, ids),
        ),
      );
  }
  for (const sourceId of await eraseInquiryOccurrences(
    tx,
    workspaceId,
    scope.conversationIds,
  )) {
    sourceIds.add(sourceId);
  }
  for (const ids of chunks(scope.leadIds, DELETE_CHUNK)) {
    await tx
      .delete(lead)
      .where(and(eq(lead.workspaceId, workspaceId), inArray(lead.id, ids)));
  }
  for (const ids of chunks(scope.appointmentIds, DELETE_CHUNK)) {
    await tx
      .delete(appointmentRequest)
      .where(
        and(
          eq(appointmentRequest.workspaceId, workspaceId),
          inArray(appointmentRequest.id, ids),
        ),
      );
  }
  for (const ids of chunks(scope.conversationIds, DELETE_CHUNK)) {
    await tx
      .delete(conversation)
      .where(
        and(
          eq(conversation.workspaceId, workspaceId),
          inArray(conversation.id, ids),
        ),
      );
  }
  for (const ids of chunks(scope.contactIds, DELETE_CHUNK)) {
    await tx
      .delete(contact)
      .where(
        and(eq(contact.workspaceId, workspaceId), inArray(contact.id, ids)),
      );
  }
  // Last: a writer that held a message / job lock (e.g. a WhatsApp delivery
  // failure) and inserted a notification has committed by now, since the
  // conversation deletes above waited for it.
  for (const ids of chunks(notificationRefs(scope), DELETE_CHUNK)) {
    await tx
      .delete(notification)
      .where(
        and(
          eq(notification.workspaceId, workspaceId),
          inArray(notification.resourceRef, ids),
        ),
      );
  }
  return [...sourceIds].sort();
}
