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
import { generateId, HttpException } from "@workspace/shared/utils";
import { getDeleteUrl, getSignedUrl } from "@workspace/storage/server";

import { recordAuditEvent } from "../audit/service";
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

/** Who asks, plus request metadata for the audit trail. */
export interface PrivacyActor {
  workspaceId: string;
  userId: string;
  ipAddress?: string | null;
  userAgent?: string | null;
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
 * Digit-only forms a stored phone may take. Stored numbers come in E.164
 * (`+9665…`, WhatsApp) and as typed in chat (`05…`), so a Saudi local number
 * and its international form match each other.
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

function digitsOf(column: SQL | typeof contact.phone | typeof lead.phone) {
  return sql<string>`regexp_replace(coalesce(${column}, ''), '\\D', '', 'g')`;
}

function phoneSqlCandidates(phones: Iterable<string>): string[] {
  const out = new Set<string>();
  for (const phone of phones) {
    for (const candidate of phoneDigitCandidates(phone)) out.add(candidate);
  }
  return [...out];
}

// ---------------------------------------------------------------------------
// Resolution
// ---------------------------------------------------------------------------

/**
 * Finds the subject's rows. One expansion step, no fixpoint: the lookup
 * (or one conversation) finds seed contacts; their emails / phones / widget
 * visitor ids find the same person's other contact rows; all of these find
 * the conversations, leads and appointments. With `lock`, the contact and
 * conversation rows are locked FOR UPDATE: no attachment, message, lead or
 * appointment can be added to them (each insert's FK check needs a KEY
 * SHARE lock) until the transaction ends.
 */
export async function resolveSubject(
  exec: Executor,
  workspaceId: string,
  lookup: SubjectLookup,
  options: { lock?: boolean } = {},
): Promise<SubjectScope> {
  const emails = new Set<string>();
  const phones = new Set<string>();
  const visitorIds = new Set<string>();
  const seedContactIds = new Set<string>();
  let seedConversationId: string | null = null;

  if (lookup.type === "email") emails.add(normalizeSubjectEmail(lookup.value));
  if (lookup.type === "phone") phones.add(lookup.value);
  if (lookup.type === "contactId") seedContactIds.add(lookup.value);

  if (lookup.type === "conversationId") {
    const [seed] = await exec
      .select({
        id: conversation.id,
        contactId: conversation.contactId,
        visitorId: conversation.visitorId,
        channel: conversation.channel,
      })
      .from(conversation)
      .where(
        and(
          eq(conversation.workspaceId, workspaceId),
          eq(conversation.id, lookup.value),
        ),
      );
    if (!seed) return emptyScope();
    seedConversationId = seed.id;
    if (seed.contactId) seedContactIds.add(seed.contactId);
    if (
      seed.visitorId &&
      (VISITOR_KEYED_CHANNELS as readonly string[]).includes(seed.channel)
    ) {
      visitorIds.add(seed.visitorId);
    }
  }

  const contactMatch = () => {
    const phoneDigits = phoneSqlCandidates(phones);
    return or(
      seedContactIds.size > 0
        ? inArray(contact.id, [...seedContactIds])
        : undefined,
      emails.size > 0
        ? inArray(sql`lower(${contact.email})`, [...emails])
        : undefined,
      phoneDigits.length > 0
        ? inArray(digitsOf(contact.phone), phoneDigits)
        : undefined,
      visitorIds.size > 0
        ? inArray(contact.visitorId, [...visitorIds])
        : undefined,
    );
  };

  // Seed contacts give their identifiers to the expansion: the email
  // lookup's contact may hold the phone a lead was captured with.
  const seedMatch = contactMatch();
  if (seedMatch) {
    const seeds = await exec
      .select({
        email: contact.email,
        phone: contact.phone,
        visitorId: contact.visitorId,
      })
      .from(contact)
      .where(and(eq(contact.workspaceId, workspaceId), seedMatch));
    for (const row of seeds) {
      if (row.email) emails.add(normalizeSubjectEmail(row.email));
      if (row.phone) phones.add(row.phone);
      if (row.visitorId) visitorIds.add(row.visitorId);
    }
  }

  const finalMatch = contactMatch();
  const contactQuery = finalMatch
    ? exec
        .select({ id: contact.id, visitorId: contact.visitorId })
        .from(contact)
        .where(and(eq(contact.workspaceId, workspaceId), finalMatch))
    : null;
  const contacts = contactQuery
    ? await (options.lock ? contactQuery.for("update") : contactQuery)
    : [];
  const contactIds = contacts.map((row) => row.id);
  for (const row of contacts) {
    if (row.visitorId) visitorIds.add(row.visitorId);
  }
  const phoneDigits = phoneSqlCandidates(phones);

  const conversationMatch = or(
    contactIds.length > 0
      ? inArray(conversation.contactId, contactIds)
      : undefined,
    visitorIds.size > 0
      ? and(
          inArray(conversation.visitorId, [...visitorIds]),
          inArray(conversation.channel, [...VISITOR_KEYED_CHANNELS]),
        )
      : undefined,
    seedConversationId ? eq(conversation.id, seedConversationId) : undefined,
  );
  const conversationQuery = conversationMatch
    ? exec
        .select({ id: conversation.id })
        .from(conversation)
        .where(
          and(eq(conversation.workspaceId, workspaceId), conversationMatch),
        )
    : null;
  const conversations = conversationQuery
    ? await (options.lock ? conversationQuery.for("update") : conversationQuery)
    : [];
  const conversationIds = conversations.map((row) => row.id);

  const leadMatch = or(
    contactIds.length > 0 ? inArray(lead.contactId, contactIds) : undefined,
    conversationIds.length > 0
      ? inArray(lead.conversationId, conversationIds)
      : undefined,
    emails.size > 0
      ? inArray(sql`lower(${lead.email})`, [...emails])
      : undefined,
    phoneDigits.length > 0
      ? inArray(digitsOf(lead.phone), phoneDigits)
      : undefined,
    visitorIds.size > 0
      ? and(
          inArray(lead.visitorId, [...visitorIds]),
          inArray(lead.source, [...VISITOR_KEYED_CHANNELS]),
        )
      : undefined,
  );
  const leads = leadMatch
    ? await exec
        .select({ id: lead.id })
        .from(lead)
        .where(and(eq(lead.workspaceId, workspaceId), leadMatch))
    : [];

  const appointmentMatch = or(
    contactIds.length > 0
      ? inArray(appointmentRequest.contactId, contactIds)
      : undefined,
    conversationIds.length > 0
      ? inArray(appointmentRequest.conversationId, conversationIds)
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
    contactIds,
    conversationIds,
    leadIds: leads.map((row) => row.id),
    appointmentIds: appointments.map((row) => row.id),
  };
}

function emptyScope(): SubjectScope {
  return {
    contactIds: [],
    conversationIds: [],
    leadIds: [],
    appointmentIds: [],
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
): Promise<{ found: boolean; counts: SubjectCounts }> {
  return db.transaction(
    async (tx) => {
      const scope = await resolveSubject(tx, workspaceId, lookup);
      return {
        found: !isEmptyScope(scope),
        counts: await countSubject(tx, workspaceId, scope),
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
  /** Set when a cap cut the payload: what was left out, and how much. */
  truncated: { conversations?: number; messages?: number } | null;
  data: Record<string, unknown[]>;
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
          ),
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
        tx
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
          .where(inConversations(message.conversationId))
          .orderBy(message.conversationId, message.createdAt, message.id)
          .limit(SUBJECT_EXPORT_MAX_MESSAGES),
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
          ),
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
          ),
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
          ),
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
          ),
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
          ),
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
          ),
        tx
          .select({
            id: toolInvocation.id,
            conversationId: toolInvocation.conversationId,
            status: toolInvocation.status,
            inputArgs: toolInvocation.inputArgs,
            outputResult: toolInvocation.outputResult,
            createdAt: toolInvocation.createdAt,
          })
          .from(toolInvocation)
          .where(
            and(
              eq(toolInvocation.workspaceId, workspaceId),
              inConversations(toolInvocation.conversationId),
            ),
          ),
        tx
          .select({
            id: unresolvedInquiry.id,
            lastConversationId: unresolvedInquiry.lastConversationId,
            sampleQuestion: unresolvedInquiry.sampleQuestion,
            lastSeenAt: unresolvedInquiry.lastSeenAt,
          })
          .from(unresolvedInquiry)
          .where(
            and(
              eq(unresolvedInquiry.workspaceId, workspaceId),
              inConversations(unresolvedInquiry.lastConversationId),
            ),
          ),
      ]);

      return {
        counts,
        conversationsLeftOut:
          scope.conversationIds.length - conversationIds.length,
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

  const { attachments, conversationsLeftOut, counts, ...rest } = snapshot;
  const messagesLeftOut = Math.max(0, counts.messages - rest.messages.length);
  const attachmentManifest = await Promise.all(
    attachments.map(async ({ storagePath, ...row }) => ({
      ...row,
      downloadUrl: await signUrl(storagePath).catch(() => null),
    })),
  );

  const receiptId = generateId();
  await recordAuditEvent({
    workspaceId,
    actorType: "user",
    actorId: actor.userId,
    action: "privacy.subject_exported",
    resourceType: "data_subject",
    resourceId: receiptId,
    ipAddress: actor.ipAddress,
    userAgent: actor.userAgent,
    diff: { lookupType: lookup.type, counts: { ...counts } },
  });

  return {
    format: SUBJECT_EXPORT_FORMAT,
    workspaceId,
    receiptId,
    exportedAt: new Date().toISOString(),
    lookupType: lookup.type,
    counts,
    truncated:
      conversationsLeftOut > 0 || messagesLeftOut > 0
        ? {
            ...(conversationsLeftOut > 0
              ? { conversations: conversationsLeftOut }
              : {}),
            ...(messagesLeftOut > 0 ? { messages: messagesLeftOut } : {}),
          }
        : null,
    data: {
      contacts: rest.contacts,
      conversations: rest.conversations,
      messages: rest.messages,
      attachments: attachmentManifest,
      feedback: rest.feedback,
      leads: rest.leads,
      appointments: rest.appointments,
      whatsappOptOuts: rest.whatsappOptOuts,
      notifications: rest.notifications,
      toolInvocations: rest.toolInvocations,
      unresolvedInquiries: rest.unresolvedInquiries,
    },
  };
}

// ---------------------------------------------------------------------------
// Erase
// ---------------------------------------------------------------------------

/**
 * Deletes one object through a presigned DELETE (the storage package's
 * delete helper). S3 answers 204 for a missing key, so a retry is safe.
 */
async function deleteStoredObject(path: string): Promise<void> {
  const { url } = await getDeleteUrl({ path });
  const res = await fetch(url, {
    method: "DELETE",
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok && res.status !== 404) {
    throw new Error(`Storage delete failed (${res.status})`);
  }
}

async function deleteObjects(
  paths: string[],
  deleteObject: StoredObjectDeleter,
): Promise<void> {
  const queue = [...paths];
  const workers = Array.from(
    { length: Math.min(STORAGE_DELETE_CONCURRENCY, queue.length) },
    async () => {
      for (let path = queue.shift(); path; path = queue.shift()) {
        await deleteObject(path);
      }
    },
  );
  try {
    await Promise.all(workers);
  } catch {
    // The path names workspace + conversation ids only, but the request
    // fails as a whole: nothing in the database was touched yet.
    throw new HttpException(HttpStatusCode.BAD_GATEWAY, {
      code: "privacy.storage_delete_failed",
      message:
        "Could not delete the subject's stored files; nothing was erased",
    });
  }
}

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
  return rows.map((row) => row.storagePath);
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
 * Every call records one audit event (lookup type + counts, no identifier).
 */
export async function eraseSubject(
  actor: PrivacyActor,
  lookup: SubjectLookup,
  deps: { deleteObject?: StoredObjectDeleter } = {},
): Promise<SubjectEraseResult> {
  const { workspaceId } = actor;
  const deleteObject = deps.deleteObject ?? deleteStoredObject;
  const receiptId = generateId();

  const initial = await resolveSubject(db, workspaceId, lookup);
  const deleted = new Set(
    await attachmentPaths(db, workspaceId, initial.conversationIds),
  );
  await deleteObjects([...deleted], deleteObject);

  for (let attempt = 1; ; attempt += 1) {
    try {
      return await db.transaction(async (tx) => {
        const scope = await resolveSubject(tx, workspaceId, lookup, {
          lock: true,
        });
        const extra = (
          await attachmentPaths(tx, workspaceId, scope.conversationIds)
        ).filter((path) => !deleted.has(path));
        if (extra.length > 0) throw new NewAttachmentsDuringErase(extra);

        const counts = await countSubject(tx, workspaceId, scope);
        await deleteSubjectRows(tx, workspaceId, scope);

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
            ipAddress: actor.ipAddress,
            userAgent: actor.userAgent,
            diff: { lookupType: lookup.type, counts: { ...counts } },
          },
          tx,
        );
        return { receiptId, counts };
      });
    } catch (error) {
      if (
        !(error instanceof NewAttachmentsDuringErase) ||
        attempt >= ERASE_MAX_ATTEMPTS
      ) {
        if (error instanceof NewAttachmentsDuringErase) {
          throw new HttpException(HttpStatusCode.CONFLICT, {
            code: "privacy.erase_busy",
            message: "The subject is receiving new files; try again",
          });
        }
        throw error;
      }
      await deleteObjects(error.paths, deleteObject);
      for (const path of error.paths) deleted.add(path);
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
): Promise<void> {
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
    // The sample question is this subject's own words.
    await tx
      .delete(unresolvedInquiry)
      .where(
        and(
          eq(unresolvedInquiry.workspaceId, workspaceId),
          inArray(unresolvedInquiry.lastConversationId, ids),
        ),
      );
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
}
