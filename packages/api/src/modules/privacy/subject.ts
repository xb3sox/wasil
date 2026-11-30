/**
 * PDPL data-subject requests (issue #76, slice 1): export and erase
 * everything one workspace holds about one contact / visitor, found by
 * email, phone, contact id or conversation id.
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
import { and, count, eq, inArray, or, sql } from "@workspace/db";
import {
  appointmentRequest,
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

import { recordAuditEvent } from "../audit/service";
import { deleteStoredObject } from "../chat/attachments";
import { normalizePhone } from "../chat/directives";

import type { AuditTx } from "../audit/service";
import type { Column, SQL } from "@workspace/db";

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

/** Export caps: the payload names what was cut, never truncates silently. */
export const SUBJECT_EXPORT_MAX_CONVERSATIONS = 1_000;
export const SUBJECT_EXPORT_MAX_MESSAGES = 20_000;
/** Row cap for every other section (attachments, tool calls, leads, ...). */
export const SUBJECT_EXPORT_MAX_ROWS = 5_000;
/** Upper bound of the serialized export (rows only; the envelope is tiny). */
export const SUBJECT_EXPORT_MAX_BYTES = 25 * 1024 * 1024;
/** Rows per DELETE statement inside the erase transaction. */
const DELETE_CHUNK = 200;
/** Object deletes in flight at once. */
const STORAGE_DELETE_CONCURRENCY = 8;
/** Erase retries when attachments appear between storage and DB steps. */
const ERASE_MAX_ATTEMPTS = 3;

// Visitor ids are only a person key on public channels. Playground rows use
// the staff member's user id and some WhatsApp paths store "": expanding
// through those would sweep other people's threads.
const VISITOR_KEYED_CHANNELS = ["widget", "hosted"] as const;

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

/** A stored phone as digits, without a leading `00` (see above). */
function digitsOf(column: typeof contact.phone | typeof lead.phone) {
  return sql<string>`regexp_replace(regexp_replace(coalesce(${column}, ''), '\\D', '', 'g'), '^00', '')`;
}

// ---------------------------------------------------------------------------
// Resolution
// ---------------------------------------------------------------------------

/** Rounds before a still-growing match is refused as too broad. */
const MAX_RESOLVE_ROUNDS = 6;

const isVisitorKeyed = (channel: string | null) =>
  channel !== null &&
  (VISITOR_KEYED_CHANNELS as readonly string[]).includes(channel);

/**
 * Finds the subject's rows: the closure of "the same person" over contacts,
 * conversations and leads. A contact gives its email / phone / widget
 * visitor id; a conversation its contact and widget visitor id; a lead its
 * email / phone, contact and conversation. Rounds repeat until nothing new
 * is found (a few in practice); a match that keeps growing is refused
 * rather than erased half-way. Only rows found by a workspace-filtered query
 * enter the scope, so an id from another workspace matches nothing.
 *
 * With `lock`, the found contact and conversation rows are then locked FOR
 * UPDATE: no attachment, message, lead or appointment can be added to them
 * (each insert's FK check needs a KEY SHARE lock) until the transaction
 * ends.
 */
export async function resolveSubject(
  exec: Executor,
  workspaceId: string,
  lookup: SubjectLookup,
  options: {
    lock?: boolean;
    /**
     * Ids that must stay in scope even if the identifier no longer reaches
     * them (the erase's earlier scope, whose files are already deleted).
     * Workspace-filtered like every other id.
     */
    seed?: Pick<SubjectScope, "contactIds" | "conversationIds" | "leadIds">;
  } = {},
): Promise<SubjectScope> {
  const emails = new Set<string>();
  const phones = new Set<string>();
  const visitorIds = new Set<string>();
  const contactIds = new Set<string>(options.seed?.contactIds);
  const conversationIds = new Set<string>(options.seed?.conversationIds);
  const leadIds = new Set<string>(options.seed?.leadIds);
  // Raw ids from the request only match; found rows fill the scope.
  const seedContactIds = lookup.type === "contactId" ? [lookup.value] : [];
  // A lead's conversation id only matches the workspace-filtered
  // conversation query. The tenant-qualified FK (migration 0045) already
  // keeps it inside the workspace; this is defence in depth.
  const candidateConversationIds = new Set<string>();
  const seedConversationIds =
    lookup.type === "conversationId" ? [lookup.value] : [];

  const addPhone = (raw: string | null) => {
    if (!raw) return;
    for (const candidate of phoneDigitCandidates(raw)) phones.add(candidate);
  };
  if (lookup.type === "email") emails.add(normalizeSubjectEmail(lookup.value));
  if (lookup.type === "phone") addPhone(lookup.value);

  const size = () =>
    candidateConversationIds.size +
    emails.size +
    phones.size +
    visitorIds.size +
    contactIds.size +
    conversationIds.size +
    leadIds.size;

  for (let round = 0; ; round += 1) {
    if (round >= MAX_RESOLVE_ROUNDS) {
      throw new HttpException(HttpStatusCode.UNPROCESSABLE_ENTITY, {
        code: "privacy.subject_too_broad",
        message: "This identifier links too many records; use a narrower one",
      });
    }
    const before = size();

    const contactMatch = or(
      contactIds.size + seedContactIds.length > 0
        ? inArray(contact.id, [...contactIds, ...seedContactIds])
        : undefined,
      emails.size > 0
        ? inArray(sql`lower(${contact.email})`, [...emails])
        : undefined,
      phones.size > 0
        ? inArray(digitsOf(contact.phone), [...phones])
        : undefined,
      visitorIds.size > 0
        ? inArray(contact.visitorId, [...visitorIds])
        : undefined,
    );
    if (contactMatch) {
      const rows = await exec
        .select({
          id: contact.id,
          email: contact.email,
          phone: contact.phone,
          visitorId: contact.visitorId,
        })
        .from(contact)
        .where(and(eq(contact.workspaceId, workspaceId), contactMatch));
      for (const row of rows) {
        contactIds.add(row.id);
        if (row.email) emails.add(normalizeSubjectEmail(row.email));
        addPhone(row.phone);
        if (row.visitorId) visitorIds.add(row.visitorId);
      }
    }

    const conversationMatch = or(
      conversationIds.size +
        candidateConversationIds.size +
        seedConversationIds.length >
        0
        ? inArray(conversation.id, [
            ...conversationIds,
            ...candidateConversationIds,
            ...seedConversationIds,
          ])
        : undefined,
      contactIds.size > 0
        ? inArray(conversation.contactId, [...contactIds])
        : undefined,
      visitorIds.size > 0
        ? and(
            inArray(conversation.visitorId, [...visitorIds]),
            inArray(conversation.channel, [...VISITOR_KEYED_CHANNELS]),
          )
        : undefined,
    );
    if (conversationMatch) {
      const rows = await exec
        .select({
          id: conversation.id,
          contactId: conversation.contactId,
          visitorId: conversation.visitorId,
          channel: conversation.channel,
        })
        .from(conversation)
        .where(
          and(eq(conversation.workspaceId, workspaceId), conversationMatch),
        );
      for (const row of rows) {
        conversationIds.add(row.id);
        if (row.contactId) contactIds.add(row.contactId);
        if (row.visitorId && isVisitorKeyed(row.channel)) {
          visitorIds.add(row.visitorId);
        }
      }
    }

    const leadMatch = or(
      contactIds.size > 0
        ? inArray(lead.contactId, [...contactIds])
        : undefined,
      conversationIds.size > 0
        ? inArray(lead.conversationId, [...conversationIds])
        : undefined,
      emails.size > 0
        ? inArray(sql`lower(${lead.email})`, [...emails])
        : undefined,
      phones.size > 0 ? inArray(digitsOf(lead.phone), [...phones]) : undefined,
      visitorIds.size > 0
        ? and(
            inArray(lead.visitorId, [...visitorIds]),
            inArray(lead.source, [...VISITOR_KEYED_CHANNELS]),
          )
        : undefined,
    );
    if (leadMatch) {
      const rows = await exec
        .select({
          id: lead.id,
          contactId: lead.contactId,
          conversationId: lead.conversationId,
          email: lead.email,
          phone: lead.phone,
          visitorId: lead.visitorId,
          source: lead.source,
        })
        .from(lead)
        .where(and(eq(lead.workspaceId, workspaceId), leadMatch));
      for (const row of rows) {
        leadIds.add(row.id);
        if (row.contactId) contactIds.add(row.contactId);
        if (row.conversationId)
          candidateConversationIds.add(row.conversationId);
        if (row.email) emails.add(normalizeSubjectEmail(row.email));
        addPhone(row.phone);
        if (row.visitorId && isVisitorKeyed(row.source)) {
          visitorIds.add(row.visitorId);
        }
      }
    }

    if (size() === before) break;
  }

  // Ids reached through a lead or a conversation are only candidates: the
  // scope keeps what a workspace-filtered query returns (the composite FKs
  // already forbid cross-workspace links; defence in depth). With `lock`, these reads lock the rows,
  // and leads are read again afterwards: no new lead can reference a locked
  // contact or conversation until the transaction ends.
  const contactQuery = exec
    .select({ id: contact.id })
    .from(contact)
    .where(
      and(
        eq(contact.workspaceId, workspaceId),
        inIds(contact.id, [...contactIds]),
      ),
    );
  const conversationQuery = exec
    .select({ id: conversation.id })
    .from(conversation)
    .where(
      and(
        eq(conversation.workspaceId, workspaceId),
        inIds(conversation.id, [...conversationIds]),
      ),
    );
  // Lock order: conversations, then contacts, the order lead capture and
  // the inbox take them in (a deadlock is retried by the erase anyway).
  const foundConversations = options.lock
    ? await conversationQuery.for("update")
    : await conversationQuery;
  const foundContacts = options.lock
    ? await contactQuery.for("update")
    : await contactQuery;
  contactIds.clear();
  for (const row of foundContacts) contactIds.add(row.id);
  conversationIds.clear();
  for (const row of foundConversations) conversationIds.add(row.id);

  const finalLeads = await exec
    .select({ id: lead.id })
    .from(lead)
    .where(
      and(
        eq(lead.workspaceId, workspaceId),
        or(
          inIds(lead.id, [...leadIds]),
          inIds(lead.contactId, [...contactIds]),
          inIds(lead.conversationId, [...conversationIds]),
        ),
      ),
    );
  leadIds.clear();
  for (const row of finalLeads) leadIds.add(row.id);

  const appointmentMatch = or(
    contactIds.size > 0
      ? inArray(appointmentRequest.contactId, [...contactIds])
      : undefined,
    conversationIds.size > 0
      ? inArray(appointmentRequest.conversationId, [...conversationIds])
      : undefined,
  );
  const appointments = appointmentMatch
    ? await exec
        .select({ id: appointmentRequest.id })
        .from(appointmentRequest)
        .where(
          and(
            eq(appointmentRequest.workspaceId, workspaceId),
            appointmentMatch,
          ),
        )
    : [];

  return {
    contactIds: [...contactIds],
    conversationIds: [...conversationIds],
    leadIds: [...leadIds],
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

function inIds(column: Column, ids: string[]): SQL {
  return ids.length > 0 ? inArray(column, ids) : none;
}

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

export async function previewSubject(
  workspaceId: string,
  lookup: SubjectLookup,
): Promise<{
  found: boolean;
  counts: SubjectCounts;
  /** Ids only (no contact details): echo them back to erase. */
  contactIds: string[];
}> {
  return db.transaction(
    async (tx) => {
      const scope = await resolveSubject(tx, workspaceId, lookup);
      return {
        found: !isEmptyScope(scope),
        counts: await countSubject(tx, workspaceId, scope),
        contactIds: [...scope.contactIds].sort(),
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

export interface SubjectExport {
  format: typeof SUBJECT_EXPORT_FORMAT;
  workspaceId: string;
  receiptId: string;
  exportedAt: string;
  lookupType: SubjectLookupType;
  counts: SubjectCounts;
  /** Set when a cap cut the payload: rows left out, per section. */
  truncated: Partial<Record<keyof SubjectCounts, number>> | null;
  /**
   * More messages / tool calls remain: send this back as `continueFrom` to
   * get the next page (bulk sections only). Null: the export is complete.
   */
  next: ExportContinuation | null;
  data: Record<string, Record<string, unknown>[]>;
}

/**
 * Where a continuation page resumes, per bulk section: an id = after that
 * row, null = from the start; an absent key = that section is done.
 */
export interface ExportContinuation {
  messagesAfter?: string | null;
  toolInvocationsAfter?: string | null;
}

interface BulkRows<T> {
  rows: T[];
  hasMore: boolean;
}

const emptyBulk = <T>(): Promise<BulkRows<T>> =>
  Promise.resolve({ rows: [], hasMore: false });

/** Keeps at least one row, so a page always makes progress. */
function idsForPage(
  sizes: { id: string; bytes: number | string | null }[],
  max: number,
): BulkRows<string> {
  const page = sizes.slice(0, max);
  const ids = idsWithinBudget(page);
  if (ids.length === 0 && page[0]) ids.push(page[0].id);
  return { rows: ids, hasMore: ids.length < sizes.length };
}

function continuationGone(): HttpException {
  return new HttpException(HttpStatusCode.CONFLICT, {
    code: "privacy.export_changed",
    message: "The subject's records changed; start the export again",
  });
}

type ExportMessageRow = Awaited<
  ReturnType<typeof loadMessages>
>["rows"][number];
type ExportToolInvocationRow = Awaited<
  ReturnType<typeof loadToolInvocations>
>["rows"][number];

/**
 * The subject's messages in a stable order (conversation, time, id), after
 * the `after` row when continuing, sized in SQL first so only rows within
 * the byte budget are ever loaded. The anchor is compared as a row tuple in
 * SQL (no timestamp round trip through JS).
 */
async function loadMessages(
  tx: Executor,
  conversationIds: string[],
  after: string | null,
) {
  if (after) {
    const [anchor] = await tx
      .select({ id: message.id })
      .from(message)
      .where(
        and(
          eq(message.id, after),
          inIds(message.conversationId, conversationIds),
        ),
      );
    if (!anchor) throw continuationGone();
  }
  const afterAnchor = after
    ? sql`(${message.conversationId}, ${message.createdAt}, ${message.id}) > (select a.conversation_id, a.created_at, a.id from message a where a.id = ${after})`
    : undefined;
  const sizes = await tx
    .select({
      id: message.id,
      bytes: sql<number>`octet_length(${message.content}) + coalesce(octet_length(${message.metadata}::text), 0)`,
    })
    .from(message)
    .where(and(inIds(message.conversationId, conversationIds), afterAnchor))
    .orderBy(message.conversationId, message.createdAt, message.id)
    .limit(SUBJECT_EXPORT_MAX_MESSAGES + 1);
  const page = idsForPage(sizes, SUBJECT_EXPORT_MAX_MESSAGES);
  const rows = await tx
    .select({
      id: message.id,
      conversationId: message.conversationId,
      senderType: message.senderType,
      content: message.content,
      deliveryStatus: message.deliveryStatus,
      metadata: message.metadata,
      createdAt: message.createdAt,
    })
    .from(message)
    .where(inIds(message.id, page.rows))
    .orderBy(message.conversationId, message.createdAt, message.id);
  return { rows, hasMore: page.hasMore };
}

/** Same as `loadMessages`, for tool calls (ordered by time, id). */
async function loadToolInvocations(
  tx: Executor,
  workspaceId: string,
  conversationIds: string[],
  after: string | null,
) {
  const inScope = and(
    eq(toolInvocation.workspaceId, workspaceId),
    inIds(toolInvocation.conversationId, conversationIds),
  );
  if (after) {
    const [anchor] = await tx
      .select({ id: toolInvocation.id })
      .from(toolInvocation)
      .where(and(eq(toolInvocation.id, after), inScope));
    if (!anchor) throw continuationGone();
  }
  const afterAnchor = after
    ? sql`(${toolInvocation.createdAt}, ${toolInvocation.id}) > (select a.created_at, a.id from tool_invocation a where a.id = ${after})`
    : undefined;
  const sizes = await tx
    .select({
      id: toolInvocation.id,
      bytes: sql<number>`octet_length(${toolInvocation.inputArgs}::text) + coalesce(octet_length(${toolInvocation.outputResult}::text), 0)`,
    })
    .from(toolInvocation)
    .where(and(inScope, afterAnchor))
    .orderBy(toolInvocation.createdAt, toolInvocation.id)
    .limit(SUBJECT_EXPORT_MAX_ROWS + 1);
  const page = idsForPage(sizes, SUBJECT_EXPORT_MAX_ROWS);
  const rows = await tx
    .select({
      id: toolInvocation.id,
      conversationId: toolInvocation.conversationId,
      status: toolInvocation.status,
      inputArgs: toolInvocation.inputArgs,
      outputResult: toolInvocation.outputResult,
      createdAt: toolInvocation.createdAt,
    })
    .from(toolInvocation)
    .where(and(inScope, inIds(toolInvocation.id, page.rows)))
    .orderBy(toolInvocation.createdAt, toolInvocation.id);
  return { rows, hasMore: page.hasMore };
}

/**
 * One JSON document with every row the workspace holds about the subject,
 * read from one snapshot. Attachments are listed in a manifest (metadata +
 * a short-lived signed download URL), never inlined. Secrets never appear:
 * the subject tables hold none. Returns null when nothing matches.
 */
export async function exportSubject(
  actor: PrivacyActor,
  lookup: SubjectLookup,
  deps: { signUrl?: StoredObjectSigner } = {},
  continueFrom?: ExportContinuation,
): Promise<SubjectExport | null> {
  const { workspaceId } = actor;
  const signUrl = deps.signUrl ?? signStoredObject;

  const snapshot = await db.transaction(
    async (tx) => {
      const scope = await resolveSubject(tx, workspaceId, lookup);
      if (isEmptyScope(scope)) return null;
      const counts = await countSubject(tx, workspaceId, scope);

      const conversationIds = scope.conversationIds.slice(
        0,
        SUBJECT_EXPORT_MAX_CONVERSATIONS,
      );
      const inConversations = (column: Column) =>
        inIds(column, conversationIds);

      const [
        contacts,
        conversations,
        messages,
        attachments,
        feedback,
        leads,
        appointments,
        whatsappOptOuts,
        notifications,
        toolInvocations,
        unresolvedInquiries,
      ] = await Promise.all([
        tx
          .select({
            id: contact.id,
            name: contact.name,
            email: contact.email,
            phone: contact.phone,
            visitorId: contact.visitorId,
            channel: contact.channel,
            createdAt: contact.createdAt,
            updatedAt: contact.updatedAt,
          })
          .from(contact)
          .where(
            and(
              eq(contact.workspaceId, workspaceId),
              inIds(contact.id, scope.contactIds),
            ),
          )
          .limit(SUBJECT_EXPORT_MAX_ROWS),
        tx
          .select({
            id: conversation.id,
            agentId: conversation.agentId,
            contactId: conversation.contactId,
            visitorId: conversation.visitorId,
            channel: conversation.channel,
            status: conversation.status,
            handlingMode: conversation.handlingMode,
            title: conversation.title,
            escalationReason: conversation.escalationReason,
            aiSummary: conversation.aiSummary,
            csatRating: conversation.csatRating,
            csatAt: conversation.csatAt,
            lastMessageAt: conversation.lastMessageAt,
            createdAt: conversation.createdAt,
          })
          .from(conversation)
          .where(
            and(
              eq(conversation.workspaceId, workspaceId),
              inIds(conversation.id, conversationIds),
            ),
          )
          .orderBy(conversation.createdAt, conversation.id),
        // Bulk sections: every subject conversation, byte-bounded, resumable.
        continueFrom && !("messagesAfter" in continueFrom)
          ? emptyBulk<ExportMessageRow>()
          : loadMessages(
              tx,
              scope.conversationIds,
              continueFrom?.messagesAfter ?? null,
            ),
        tx
          .select({
            id: messageAttachment.id,
            conversationId: messageAttachment.conversationId,
            messageId: messageAttachment.messageId,
            filename: messageAttachment.filename,
            mimeType: messageAttachment.mimeType,
            sizeBytes: messageAttachment.sizeBytes,
            sha256: messageAttachment.sha256,
            storagePath: messageAttachment.storagePath,
            visionSummary: messageAttachment.visionSummary,
            createdAt: messageAttachment.createdAt,
          })
          .from(messageAttachment)
          .where(
            and(
              eq(messageAttachment.workspaceId, workspaceId),
              inConversations(messageAttachment.conversationId),
            ),
          )
          .limit(SUBJECT_EXPORT_MAX_ROWS),
        tx
          .select({
            id: messageFeedback.id,
            conversationId: messageFeedback.conversationId,
            messageId: messageFeedback.messageId,
            rating: messageFeedback.rating,
            comment: messageFeedback.comment,
            createdAt: messageFeedback.createdAt,
          })
          .from(messageFeedback)
          .where(
            and(
              eq(messageFeedback.workspaceId, workspaceId),
              inConversations(messageFeedback.conversationId),
            ),
          )
          .limit(SUBJECT_EXPORT_MAX_ROWS),
        tx
          .select({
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
          })
          .from(lead)
          .where(
            and(
              eq(lead.workspaceId, workspaceId),
              inIds(lead.id, scope.leadIds),
            ),
          )
          .limit(SUBJECT_EXPORT_MAX_ROWS),
        tx
          .select({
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
          })
          .from(appointmentRequest)
          .where(
            and(
              eq(appointmentRequest.workspaceId, workspaceId),
              inIds(appointmentRequest.id, scope.appointmentIds),
            ),
          )
          .limit(SUBJECT_EXPORT_MAX_ROWS),
        tx
          .select({
            id: whatsappOptOut.id,
            connectionId: whatsappOptOut.connectionId,
            contactId: whatsappOptOut.contactId,
            optedOut: whatsappOptOut.optedOut,
            keyword: whatsappOptOut.keyword,
            eventAt: whatsappOptOut.eventAt,
            createdAt: whatsappOptOut.createdAt,
            updatedAt: whatsappOptOut.updatedAt,
          })
          .from(whatsappOptOut)
          .where(
            and(
              eq(whatsappOptOut.workspaceId, workspaceId),
              inIds(whatsappOptOut.contactId, scope.contactIds),
            ),
          )
          .limit(SUBJECT_EXPORT_MAX_ROWS),
        tx
          .select({
            id: notification.id,
            type: notification.type,
            title: notification.title,
            body: notification.body,
            resourceRef: notification.resourceRef,
            createdAt: notification.createdAt,
          })
          .from(notification)
          .where(
            and(
              eq(notification.workspaceId, workspaceId),
              inIds(notification.resourceRef, notificationRefs(scope)),
            ),
          )
          .limit(SUBJECT_EXPORT_MAX_ROWS),
        continueFrom && !("toolInvocationsAfter" in continueFrom)
          ? emptyBulk<ExportToolInvocationRow>()
          : loadToolInvocations(
              tx,
              workspaceId,
              scope.conversationIds,
              continueFrom?.toolInvocationsAfter ?? null,
            ),
        tx
          .select({
            id: unresolvedInquiry.id,
            lastConversationId: unresolvedInquiry.lastConversationId,
            sampleQuestion: unresolvedInquiry.sampleQuestion,
            status: unresolvedInquiry.status,
            // A Q&A source staff wrote from this question (may quote it).
            resolvedSourceId: unresolvedInquiry.resolvedSourceId,
            lastSeenAt: unresolvedInquiry.lastSeenAt,
          })
          .from(unresolvedInquiry)
          .where(
            and(
              eq(unresolvedInquiry.workspaceId, workspaceId),
              inConversations(unresolvedInquiry.lastConversationId),
            ),
          )
          .limit(SUBJECT_EXPORT_MAX_ROWS),
      ]);

      return {
        counts,
        contacts,
        conversations,
        messages,
        attachments,
        feedback,
        leads,
        appointments,
        whatsappOptOuts,
        notifications,
        toolInvocations,
        unresolvedInquiries,
      };
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );

  if (!snapshot) return null;

  const { counts, messages, toolInvocations, ...rows } = snapshot;
  // A continuation page carries only the bulk sections it was asked for.
  const small = <T>(sectionRows: T[]): T[] => (continueFrom ? [] : sectionRows);
  const attachments = small(rows.attachments);
  let manifest: Record<string, unknown>[];
  try {
    manifest = await Promise.all(
      attachments.map(async ({ storagePath, ...row }) => ({
        ...row,
        downloadUrl: isWorkspaceObjectKey(workspaceId, storagePath)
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

  // Personal records first, bulk history last: if the byte budget runs
  // out, what is cut is named per section, never dropped silently.
  const fitted = fitExportToBudget(
    [
      ["contacts", small(rows.contacts)],
      ["leads", small(rows.leads)],
      ["appointments", small(rows.appointments)],
      ["whatsappOptOuts", small(rows.whatsappOptOuts)],
      ["conversations", small(rows.conversations)],
      ["feedback", small(rows.feedback)],
      ["notifications", small(rows.notifications)],
      ["unresolvedInquiries", small(rows.unresolvedInquiries)],
      ["attachments", manifest],
      ["messages", messages.rows],
      ["toolInvocations", toolInvocations.rows],
    ],
    counts,
  );
  const { data } = fitted;
  // Bulk sections continue where this page stopped; `next` is the request
  // body's `continueFrom` for the following page (null: export complete).
  const next: ExportContinuation = {};
  const bulk = [
    ["messages", "messagesAfter", messages, continueFrom?.messagesAfter],
    [
      "toolInvocations",
      "toolInvocationsAfter",
      toolInvocations,
      continueFrom?.toolInvocationsAfter,
    ],
  ] as const;
  for (const [section, key, loaded, anchor] of bulk) {
    const kept = data[section] ?? [];
    // Always make progress: one oversized row still goes out on its own.
    if (kept.length === 0 && loaded.rows.length > 0) {
      kept.push(loaded.rows[0]!);
      data[section] = kept;
    }
    if (kept.length < loaded.rows.length || loaded.hasMore) {
      const last = kept.at(-1);
      next[key] = typeof last?.id === "string" ? last.id : (anchor ?? null);
    }
  }
  const hasNext = Object.keys(next).length > 0;
  // Page one names every section that lost rows; later pages only resume.
  const truncated = continueFrom ? null : fitted.truncated;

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
      truncated: truncated ? { ...truncated } : null,
      continued: continueFrom !== undefined,
      complete: !hasNext,
    },
  });

  return {
    format: SUBJECT_EXPORT_FORMAT,
    workspaceId,
    receiptId,
    exportedAt: new Date().toISOString(),
    lookupType: lookup.type,
    counts,
    truncated,
    next: hasNext ? next : null,
    data,
  };
}

type ExportSection = keyof SubjectCounts;

/**
 * The leading ids whose stored size stays within the export byte budget, so
 * a bulk section never loads more than the export could hold.
 */
export function idsWithinBudget(
  rows: { id: string; bytes: number | string | null }[],
  budgetBytes: number = SUBJECT_EXPORT_MAX_BYTES,
): string[] {
  const ids: string[] = [];
  let total = 0;
  for (const row of rows) {
    total += Number(row.bytes ?? 0);
    if (total > budgetBytes) break;
    ids.push(row.id);
  }
  return ids;
}

/**
 * Keeps whole rows, in order, while the serialized size stays within the
 * budget. `truncated` names every section that lost rows (to the budget or
 * to a row cap) with how many, measured against the full counts.
 */
export function fitExportToBudget(
  sections: [ExportSection, Record<string, unknown>[]][],
  counts: SubjectCounts,
  budgetBytes: number = SUBJECT_EXPORT_MAX_BYTES,
): {
  data: Record<string, Record<string, unknown>[]>;
  truncated: Partial<Record<ExportSection, number>> | null;
} {
  let remaining = budgetBytes;
  const data: Record<string, Record<string, unknown>[]> = {};
  const truncated: Partial<Record<ExportSection, number>> = {};
  for (const [name, sectionRows] of sections) {
    const kept: Record<string, unknown>[] = [];
    for (const row of sectionRows) {
      const bytes = Buffer.byteLength(JSON.stringify(row), "utf8") + 1;
      if (bytes > remaining) {
        remaining = 0;
        break;
      }
      remaining -= bytes;
      kept.push(row);
    }
    data[name] = kept;
    const leftOut = counts[name] - kept.length;
    if (leftOut > 0) truncated[name] = leftOut;
  }
  return {
    data,
    truncated: Object.keys(truncated).length > 0 ? truncated : null,
  };
}

// ---------------------------------------------------------------------------
// Erase
// ---------------------------------------------------------------------------

/**
 * Deletes the objects, `progress.deleted` counting the ones gone. The first
 * failure stops every worker (none keeps deleting after the request has
 * failed) and fails the request as a whole: no database row was touched yet,
 * but objects deleted before the failure stay deleted (a retry skips them:
 * S3 answers 204 for a missing key).
 */
async function deleteObjects(
  paths: string[],
  deleteObject: StoredObjectDeleter,
  progress: { deleted: number },
): Promise<void> {
  const queue = [...paths];
  let failed = false;
  const workers = Array.from(
    { length: Math.min(STORAGE_DELETE_CONCURRENCY, queue.length) },
    async () => {
      for (let path = queue.shift(); path && !failed; path = queue.shift()) {
        try {
          await deleteObject(path);
          progress.deleted += 1;
        } catch {
          failed = true;
        }
      }
    },
  );
  await Promise.all(workers);
  if (failed) {
    throw new HttpException(HttpStatusCode.BAD_GATEWAY, {
      code: "privacy.storage_delete_failed",
      message:
        "Could not delete all of the subject's stored files; no records were erased. Try again.",
    });
  }
}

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

/**
 * Object keys of the workspace's attachment rows on these conversations.
 * Keys are written as `workspaces/<workspace id>/...` (chat attachments);
 * a key outside that prefix is never deleted from storage, since it cannot
 * be this workspace's object.
 */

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
        inArray(messageAttachment.conversationId, conversationIds),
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

/** Thrown inside the erase transaction to roll it back and retry. */
class NewAttachmentsDuringErase extends Error {
  constructor(readonly paths: string[]) {
    super("Attachments were added during the erase");
  }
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
}

/** What the owner saw in the preview and agreed to erase. */
export interface SubjectEraseExpectation {
  contactIds: string[];
  conversations: number;
  leads: number;
}

function matchesExpectation(
  scope: SubjectScope,
  expected: SubjectEraseExpectation,
): boolean {
  const ids = new Set(scope.contactIds);
  return (
    ids.size === new Set(expected.contactIds).size &&
    expected.contactIds.every((contactId) => ids.has(contactId)) &&
    scope.conversationIds.length === expected.conversations &&
    scope.leadIds.length === expected.leads
  );
}

/**
 * Hard-deletes everything the workspace holds about the subject.
 *
 * Order: stored objects first, then the rows, in ONE transaction, never
 * holding a transaction across a storage call. Storage first because the
 * attachment rows are the only record of the object keys (storage has no
 * list call): a failed storage step leaves every row in place and the erase
 * can simply be retried, while a failed DB step leaves rows pointing at
 * already-deleted objects, which the retry removes. The transaction locks
 * the subject's contacts and conversations FOR UPDATE, which blocks new
 * attachment rows on them; if one landed between the two steps, it rolls
 * back, deletes the new objects and tries again.
 *
 * Idempotent: erasing an already-erased subject succeeds with zero counts.
 *
 * Audit trail (no identifier, no PII): `privacy.subject_erase_started` is
 * committed BEFORE the first irreversible step (if it cannot be written,
 * nothing is deleted); `privacy.subject_erased` (counts) is the last
 * statement of the erase transaction; a call that fails after it started
 * records `privacy.subject_erase_failed` (files confirmed deleted, error
 * code) best effort. All three share the receipt id, so a started event
 * without an outcome marks an erase whose files may be partly gone.
 */
export async function eraseSubject(
  actor: PrivacyActor,
  lookup: SubjectLookup,
  deps: {
    deleteObject?: StoredObjectDeleter;
    /** The route always passes the preview the owner confirmed. */
    expected?: SubjectEraseExpectation;
  } = {},
): Promise<SubjectEraseResult> {
  const { workspaceId } = actor;
  const deleteObject = deps.deleteObject ?? deleteStoredObject;
  const receiptId = generateId();

  // Checked once, before anything irreversible: the scope may only grow
  // later (seeded), never be second-guessed after files are gone.
  const initial = await resolveSubject(db, workspaceId, lookup);
  if (deps.expected && !matchesExpectation(initial, deps.expected)) {
    throw new HttpException(HttpStatusCode.CONFLICT, {
      code: "privacy.scope_changed",
      message:
        "The records found for this identifier differ from the preview; preview again before erasing",
    });
  }
  const audit = (action: string, diff: Record<string, unknown>, tx?: AuditTx) =>
    recordAuditEvent(
      {
        workspaceId,
        actorType: "user",
        actorId: actor.userId,
        action,
        resourceType: "data_subject",
        resourceId: receiptId,
        diff: { lookupType: lookup.type, ...diff },
      },
      tx,
    );

  await audit("privacy.subject_erase_started", {});
  const progress = { deleted: 0 };
  try {
    return await eraseSubjectSteps(
      { actor, lookup, receiptId, audit, initial },
      deleteObject,
      progress,
    );
  } catch (error) {
    await audit("privacy.subject_erase_failed", {
      filesDeleted: progress.deleted,
      code:
        error instanceof HttpException ? (error.code ?? "unknown") : "internal",
    }).catch((auditError: unknown) => {
      // Never mask the original failure; the log line carries no PII.
      logger.error(
        {
          workspaceId,
          receiptId,
          error: auditError instanceof Error ? auditError.message : "unknown",
        },
        "privacy.subject_erase_failed audit write failed",
      );
    });
    throw error;
  }
}

/** Postgres deadlock / serialization failure: the transaction can be retried. */
function isRetryableTxError(error: unknown): boolean {
  for (let e: unknown = error; e instanceof Error; e = e.cause) {
    if ("code" in e && (e.code === "40P01" || e.code === "40001")) return true;
  }
  return false;
}

async function eraseSubjectSteps(
  ctx: {
    actor: PrivacyActor;
    lookup: SubjectLookup;
    receiptId: string;
    initial: SubjectScope;
    audit: (
      action: string,
      diff: Record<string, unknown>,
      tx?: AuditTx,
    ) => Promise<unknown>;
  },
  deleteObject: StoredObjectDeleter,
  progress: { deleted: number },
): Promise<SubjectEraseResult> {
  const { actor, lookup, receiptId, initial } = ctx;
  const { workspaceId } = actor;

  const deleted = new Set(
    await attachmentPaths(db, workspaceId, initial.conversationIds),
  );
  await deleteObjects([...deleted], deleteObject, progress);

  for (let attempt = 1; ; attempt += 1) {
    try {
      return await db.transaction(async (tx) => {
        // Seeded with the scope whose files were deleted: an identifier
        // edited meanwhile can never leave those records behind.
        const scope = await resolveSubject(tx, workspaceId, lookup, {
          lock: true,
          seed: initial,
        });
        const extra = (
          await attachmentPaths(tx, workspaceId, scope.conversationIds)
        ).filter((path) => !deleted.has(path));
        if (extra.length > 0) throw new NewAttachmentsDuringErase(extra);

        const counts = await countSubject(tx, workspaceId, scope);
        const knowledgeSourcesToReview = await deleteSubjectRows(
          tx,
          workspaceId,
          scope,
        );

        // Last statement: the audit lock is workspace-wide, so hold it for
        // as short a time as possible.
        await ctx.audit(
          "privacy.subject_erased",
          { counts: { ...counts }, knowledgeSourcesToReview },
          tx,
        );
        return { receiptId, counts, knowledgeSourcesToReview };
      });
    } catch (error) {
      const retryable =
        error instanceof NewAttachmentsDuringErase || isRetryableTxError(error);
      if (!retryable) throw error;
      if (attempt >= ERASE_MAX_ATTEMPTS) {
        throw new HttpException(HttpStatusCode.CONFLICT, {
          code: "privacy.erase_busy",
          message: "The subject's records are changing; try again",
        });
      }
      if (error instanceof NewAttachmentsDuringErase) {
        await deleteObjects(error.paths, deleteObject, progress);
        for (const path of error.paths) deleted.add(path);
      }
    }
  }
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
  for (const ids of chunks(scope.conversationIds, DELETE_CHUNK)) {
    await tx
      .delete(toolInvocation)
      .where(
        and(
          eq(toolInvocation.workspaceId, workspaceId),
          inArray(toolInvocation.conversationId, ids),
        ),
      );
    // The sample question is this subject's own words. A Q&A source staff
    // wrote from it is workspace content: kept, but reported for review.
    const removed = await tx
      .delete(unresolvedInquiry)
      .where(
        and(
          eq(unresolvedInquiry.workspaceId, workspaceId),
          inArray(unresolvedInquiry.lastConversationId, ids),
        ),
      )
      .returning({ resolvedSourceId: unresolvedInquiry.resolvedSourceId });
    for (const row of removed) {
      if (row.resolvedSourceId) sourceIds.add(row.resolvedSourceId);
    }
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
  return [...sourceIds].sort();
}
