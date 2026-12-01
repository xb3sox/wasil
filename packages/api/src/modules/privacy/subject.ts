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
import { deleteStoredObject } from "../chat/attachments";
import { normalizePhone } from "../chat/directives";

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
 */
export async function resolveSubject(
  exec: Executor,
  workspaceId: string,
  lookup: SubjectLookup,
): Promise<SubjectScope> {
  const emails = new Set<string>();
  const phones = new Set<string>();
  const visitorIds = new Set<string>();
  const contactIds = new Set<string>();
  const conversationIds = new Set<string>();
  const leadIds = new Set<string>();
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
        ? anyOf(contact.id, [...contactIds, ...seedContactIds])
        : undefined,
      emails.size > 0
        ? anyOf(sql`lower(${contact.email})`, [...emails])
        : undefined,
      phones.size > 0 ? anyOf(digitsOf(contact.phone), [...phones]) : undefined,
      visitorIds.size > 0
        ? anyOf(contact.visitorId, [...visitorIds])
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
        ? anyOf(conversation.id, [
            ...conversationIds,
            ...candidateConversationIds,
            ...seedConversationIds,
          ])
        : undefined,
      contactIds.size > 0
        ? anyOf(conversation.contactId, [...contactIds])
        : undefined,
      visitorIds.size > 0
        ? and(
            anyOf(conversation.visitorId, [...visitorIds]),
            inArray(conversation.channel, [...VISITOR_KEYED_CHANNELS]),
          )
        : undefined,
      // The handoff email a visitor left (before #244 it could be the
      // only record of their email; ":unsubscribed" marks an opt-out).
      emails.size > 0 ? anyOf(handoffEmailOf(), [...emails]) : undefined,
    );
    if (conversationMatch) {
      const rows = await exec
        .select({
          id: conversation.id,
          contactId: conversation.contactId,
          visitorId: conversation.visitorId,
          channel: conversation.channel,
          handoffEmail: handoffEmailOf(),
        })
        .from(conversation)
        .where(
          and(eq(conversation.workspaceId, workspaceId), conversationMatch),
        );
      for (const row of rows) {
        conversationIds.add(row.id);
        if (row.contactId) contactIds.add(row.contactId);
        if (row.handoffEmail) emails.add(row.handoffEmail);
        if (row.visitorId && isVisitorKeyed(row.channel)) {
          visitorIds.add(row.visitorId);
        }
      }
    }

    const leadMatch = or(
      contactIds.size > 0 ? anyOf(lead.contactId, [...contactIds]) : undefined,
      conversationIds.size > 0
        ? anyOf(lead.conversationId, [...conversationIds])
        : undefined,
      emails.size > 0
        ? anyOf(sql`lower(${lead.email})`, [...emails])
        : undefined,
      phones.size > 0 ? anyOf(digitsOf(lead.phone), [...phones]) : undefined,
      visitorIds.size > 0
        ? and(
            anyOf(lead.visitorId, [...visitorIds]),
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
  // already forbid cross-workspace links; defence in depth). Leads are read
  // again from the final contacts and conversations.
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
  const foundConversations = await conversationQuery;
  const foundContacts = await contactQuery;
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
      ? anyOf(appointmentRequest.contactId, [...contactIds])
      : undefined,
    conversationIds.size > 0
      ? anyOf(appointmentRequest.conversationId, [...conversationIds])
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

export async function previewSubject(
  workspaceId: string,
  lookup: SubjectLookup,
): Promise<{
  found: boolean;
  counts: SubjectCounts;
  /** Ids only (no contact details), so the owner can tell people apart. */
  contactIds: string[];
  conversationIds: string[];
  leadIds: string[];
  /** Send back to erase: binds it to exactly these records. */
  confirmToken: string;
}> {
  return db.transaction(
    async (tx) => {
      const scope = await resolveSubject(tx, workspaceId, lookup);
      return {
        found: !isEmptyScope(scope),
        counts: await countSubject(tx, workspaceId, scope),
        contactIds: [...scope.contactIds].sort(),
        conversationIds: [...scope.conversationIds].sort(),
        leadIds: [...scope.leadIds].sort(),
        confirmToken: signConfirmToken(workspaceId, lookup, scope),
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
  v: 1;
  workspaceId: string;
  lookupType: SubjectLookupType;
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
  v: z.literal(1),
  workspaceId: z.string(),
  lookupType: z.enum(SUBJECT_LOOKUP_TYPES),
  scope: z.string(),
  fingerprint: z.string(),
  after: z.partialRecord(
    z.enum(SUBJECT_EXPORT_SECTIONS),
    z.string().nullable(),
  ),
});

function readCursor(
  token: string,
  workspaceId: string,
  lookupType: SubjectLookupType,
): ExportCursorPayload {
  const invalid = new HttpException(HttpStatusCode.BAD_REQUEST, {
    code: "privacy.export_cursor_invalid",
    message: "This export cursor is not valid; start the export again",
  });
  const result = cursorPayloadSchema.safeParse(verifyToken(token));
  if (
    !result.success ||
    result.data.workspaceId !== workspaceId ||
    result.data.lookupType !== lookupType
  ) {
    throw invalid;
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

/**
 * Digest of the exact records an erase is confirmed for (contact,
 * conversation and lead ids). Ids only: no personal data.
 */
function confirmDigest(scope: SubjectScope): string {
  const hash = createHash("sha256");
  for (const ids of [scope.contactIds, scope.conversationIds, scope.leadIds]) {
    hash.update([...ids].sort().join(","));
    hash.update("|");
  }
  return hash.digest("base64url");
}

const confirmTokenSchema = z.object({
  v: z.literal(1),
  kind: z.literal("erase"),
  workspaceId: z.string(),
  lookupType: z.enum(SUBJECT_LOOKUP_TYPES),
  lookup: z.string(),
  digest: z.string(),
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

/** Issued by preview: what the owner saw, bound to exact record ids. */
function signConfirmToken(
  workspaceId: string,
  lookup: SubjectLookup,
  scope: SubjectScope,
): string {
  return signToken({
    v: 1,
    kind: "erase",
    workspaceId,
    lookupType: lookup.type,
    lookup: lookupKey(lookup),
    digest: confirmDigest(scope),
  });
}

function readConfirmToken(
  token: string,
  workspaceId: string,
  lookup: SubjectLookup,
): { digest: string; key: string } {
  const result = confirmTokenSchema.safeParse(verifyToken(token));
  if (
    !result.success ||
    result.data.workspaceId !== workspaceId ||
    result.data.lookupType !== lookup.type ||
    result.data.lookup !== lookupKey(lookup)
  ) {
    throw new HttpException(HttpStatusCode.BAD_REQUEST, {
      code: "privacy.confirm_token_invalid",
      message: "This confirmation is not valid; preview again",
    });
  }
  // One confirmation = this identifier + these exact records: the key for
  // replay, resume and the commit lock (two different empty lookups never
  // share it).
  // Keyed (server secret): the audit log stores this key next to record
  // ids, and an unkeyed hash would let a reader test guessed identifiers.
  const key = cursorMac(
    `erase-confirm|${result.data.lookup}|${result.data.digest}`,
  ).toString("base64url");
  return { digest: result.data.digest, key };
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
  deps: { signUrl?: StoredObjectSigner; budgetBytes?: number } = {},
  continueFrom?: string,
): Promise<SubjectExport | null> {
  const { workspaceId } = actor;
  const cursor = continueFrom
    ? readCursor(continueFrom, workspaceId, lookup.type)
    : undefined;
  const signUrl = deps.signUrl ?? signStoredObject;
  const budget = deps.budgetBytes ?? SUBJECT_EXPORT_MAX_BYTES;

  const page = await db.transaction(
    async (tx) => {
      const scope = await resolveSubject(tx, workspaceId, lookup);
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
              v: 1,
              workspaceId,
              lookupType: lookup.type,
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
  /** True when this returns an erase that had already committed. */
  replayed?: boolean;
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
 *
 * Confirmation: the preview's token binds the identifier and the exact
 * record ids. The started event records those ids; the rows step works
 * from them only (never the identifier again), a retry of a failed attempt
 * resumes them, and a replay of a committed one returns its result.
 */
export async function eraseSubject(
  actor: PrivacyActor,
  lookup: SubjectLookup,
  deps: {
    deleteObject?: StoredObjectDeleter;
    /** The route always passes the preview's token the owner confirmed. */
    confirmToken?: string;
  } = {},
): Promise<SubjectEraseResult> {
  const { workspaceId } = actor;
  const deleteObject = deps.deleteObject ?? deleteStoredObject;
  const receiptId = generateId();

  const confirmed = deps.confirmToken
    ? readConfirmToken(deps.confirmToken, workspaceId, lookup)
    : undefined;
  let initial: SubjectScope;
  if (confirmed) {
    // A replay of an erase that already committed (e.g. its response was
    // lost) gets that erase's result back.
    const done = await previousErase(db, workspaceId, confirmed.key);
    if (done) return { ...done, replayed: true };
    // A retry of an attempt that failed part-way resumes the scope that
    // attempt recorded before deleting anything, whatever the identifier
    // matches now.
    const resumed = await recordedScope(db, workspaceId, confirmed.key);
    if (resumed) {
      initial = resumed;
    } else {
      initial = await resolveSubject(db, workspaceId, lookup);
      if (confirmDigest(initial) !== confirmed.digest) {
        throw new HttpException(HttpStatusCode.CONFLICT, {
          code: "privacy.scope_changed",
          message:
            "The records found for this identifier differ from the preview; preview again before erasing",
        });
      }
    }
  } else {
    initial = await resolveSubject(db, workspaceId, lookup);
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

  // Before anything irreversible: the confirmed scope (ids only) is
  // recorded, so a failed attempt can be resumed with the same token.
  await audit("privacy.subject_erase_started", {
    confirmKey: confirmed?.key ?? null,
    scope: {
      contactIds: initial.contactIds,
      conversationIds: initial.conversationIds,
      leadIds: initial.leadIds,
    },
  });
  const progress = { deleted: 0 };
  try {
    const result = await eraseSubjectSteps(
      { actor, lookup, receiptId, audit, initial, confirmKey: confirmed?.key },
      deleteObject,
      progress,
    );
    if (result.replayed) {
      // Closes this attempt's started event: nothing new was erased.
      await audit("privacy.subject_erase_replayed", {
        originalReceiptId: result.receiptId,
      });
    }
    return result;
  } catch (error) {
    // The erase transaction may have committed with its acknowledgement
    // lost: wait for it (it holds this receipt's lock until it ends) and
    // return the committed result instead of recording a failure.
    const committed = await db
      .transaction(async (tx) => {
        await lockReceipt(tx, workspaceId, receiptId);
        return erasedByReceipt(tx, workspaceId, receiptId);
      })
      .catch(() => undefined);
    if (committed) return committed;
    if (committed === undefined) {
      // The outcome cannot be read: record nothing rather than a wrong
      // failure (the started event without an outcome marks it).
      logger.error(
        { workspaceId, receiptId },
        "privacy erase outcome unknown; no failure event recorded",
      );
      throw error;
    }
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

/**
 * The rows to erase, from the confirmed ids only (never the identifier
 * again): the confirmed contacts and conversations, locked FOR UPDATE
 * (conversations first, the order lead capture and the inbox use), then
 * what hangs off them by foreign key: threads of the confirmed contacts
 * (read after the contact locks, so one created meanwhile is included and
 * no newer one can appear), leads on the confirmed contacts / conversations
 * or confirmed lead ids, and their appointments. A new person reached only
 * through a shared email / phone / visitor id is never touched. Workspace
 * filtered throughout; rows already gone simply drop out.
 */
async function lockConfirmedScope(
  tx: AuditTx,
  workspaceId: string,
  confirmed: SubjectScope,
): Promise<SubjectScope> {
  const conversations = new Set(
    (
      await tx
        .select({ id: conversation.id })
        .from(conversation)
        .where(
          and(
            eq(conversation.workspaceId, workspaceId),
            inIds(conversation.id, confirmed.conversationIds),
          ),
        )
        .for("update")
    ).map((row) => row.id),
  );
  const contacts = (
    await tx
      .select({ id: contact.id })
      .from(contact)
      .where(
        and(
          eq(contact.workspaceId, workspaceId),
          inIds(contact.id, confirmed.contactIds),
        ),
      )
      .for("update")
  ).map((row) => row.id);
  if (contacts.length > 0) {
    const threads = await tx
      .select({ id: conversation.id })
      .from(conversation)
      .where(
        and(
          eq(conversation.workspaceId, workspaceId),
          anyOf(conversation.contactId, contacts),
        ),
      )
      .for("update");
    for (const row of threads) conversations.add(row.id);
  }
  const leads = await tx
    .select({ id: lead.id })
    .from(lead)
    .where(
      and(
        eq(lead.workspaceId, workspaceId),
        or(
          inIds(lead.id, confirmed.leadIds),
          inIds(lead.contactId, contacts),
          inIds(lead.conversationId, [...conversations]),
        ),
      ),
    );
  const appointments = await tx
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

/** Held by the erase transaction; the failure path waits on it. */
async function lockReceipt(
  tx: AuditTx,
  workspaceId: string,
  receiptId: string,
): Promise<void> {
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtext(${`privacy-erase-receipt:${workspaceId}:${receiptId}`}))`,
  );
}

/** The committed erase with this receipt id, or null. */
async function erasedByReceipt(
  exec: Executor,
  workspaceId: string,
  receiptId: string,
): Promise<SubjectEraseResult | null> {
  const [event] = await exec
    .select({ resourceId: auditEvent.resourceId, diff: auditEvent.diff })
    .from(auditEvent)
    .where(
      and(
        eq(auditEvent.workspaceId, workspaceId),
        eq(auditEvent.action, "privacy.subject_erased"),
        eq(auditEvent.resourceId, receiptId),
      ),
    )
    .limit(1);
  return event ? eraseResultOf(event) : null;
}

function eraseResultOf(event: {
  resourceId: string;
  diff: unknown;
}): SubjectEraseResult | null {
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
 * The scope an earlier attempt with this confirmation recorded before it
 * deleted anything (its started event), if any.
 */
async function recordedScope(
  exec: Executor,
  workspaceId: string,
  key: string,
): Promise<SubjectScope | null> {
  const [event] = await exec
    .select({ diff: auditEvent.diff })
    .from(auditEvent)
    .where(
      and(
        eq(auditEvent.workspaceId, workspaceId),
        eq(auditEvent.action, "privacy.subject_erase_started"),
        sql`${auditEvent.diff} ->> 'confirmKey' = ${key}`,
      ),
    )
    .orderBy(auditEvent.sequenceNumber)
    .limit(1);
  const scope = (event?.diff as { scope?: Partial<SubjectScope> } | undefined)
    ?.scope;
  if (!scope) return null;
  return {
    contactIds: scope.contactIds ?? [],
    conversationIds: scope.conversationIds ?? [],
    leadIds: scope.leadIds ?? [],
    appointmentIds: [],
  };
}

/**
 * The committed erase this confirmation already produced, if any (found by
 * the confirmation key in its audit event).
 */
async function previousErase(
  exec: Executor,
  workspaceId: string,
  digest: string,
): Promise<SubjectEraseResult | null> {
  const [event] = await exec
    .select({ resourceId: auditEvent.resourceId, diff: auditEvent.diff })
    .from(auditEvent)
    .where(
      and(
        eq(auditEvent.workspaceId, workspaceId),
        eq(auditEvent.action, "privacy.subject_erased"),
        sql`${auditEvent.diff} ->> 'confirmKey' = ${digest}`,
      ),
    )
    .orderBy(auditEvent.sequenceNumber)
    .limit(1);
  return event ? eraseResultOf(event) : null;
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
    confirmKey: string | undefined;
    audit: (
      action: string,
      diff: Record<string, unknown>,
      tx?: AuditTx,
    ) => Promise<unknown>;
  },
  deleteObject: StoredObjectDeleter,
  progress: { deleted: number },
): Promise<SubjectEraseResult> {
  const { actor, receiptId, initial } = ctx;
  const { workspaceId } = actor;

  const deleted = new Set(
    await attachmentPaths(db, workspaceId, initial.conversationIds),
  );
  await deleteObjects([...deleted], deleteObject, progress);

  for (let attempt = 1; ; attempt += 1) {
    try {
      return await db.transaction(async (tx) => {
        await lockReceipt(tx, workspaceId, receiptId);
        // One confirmation commits once: a concurrent request with the
        // same token waits here, then gets the committed result.
        if (ctx.confirmKey) {
          await tx.execute(
            sql`select pg_advisory_xact_lock(hashtext(${`privacy-erase:${workspaceId}:${ctx.confirmKey}`}))`,
          );
          const done = await previousErase(tx, workspaceId, ctx.confirmKey);
          if (done) return { ...done, replayed: true };
        }
        const scope = await lockConfirmedScope(tx, workspaceId, initial);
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
          {
            counts: { ...counts },
            knowledgeSourcesToReview,
            confirmKey: ctx.confirmKey ?? null,
          },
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
