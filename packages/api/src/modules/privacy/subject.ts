/**
 * PDPL data-subject export (issue #76, slice 1, export only): what one
 * workspace holds about one person, for the owner to hand over. The records
 * come from a lookup by email, phone, contact id or conversation id, and
 * what those records own (see `SubjectSelection`). Read-only: nothing is
 * changed or deleted here (erase is a later slice).
 *
 * Every query is scoped by the workspace id from the route, explicitly, on
 * every table (messages through their conversation's workspace): a row of
 * another workspace that links into this one (or the other way round) is
 * never read. The identifier the owner typed is never written to the audit
 * log, a log line or an error message: audit events carry the lookup TYPE,
 * the picked record ids, a random receipt id and row counts only.
 */
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import * as z from "zod";

import { and, count, eq, gt, or, sql } from "@workspace/db";
import {
  agent,
  appointmentRequest,
  channelConnection,
  contact,
  conversation,
  dataSource,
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
import { getSignedUrl } from "@workspace/storage/server";

import { deriveServerKey, recordAuditEvent } from "../audit/service";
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
 * Who asks. The request IP and user agent stay out of these audit events
 * (who = actor id; which person = picked record ids; what = counts).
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

/** Short-lived download URL for one stored object. */
export type StoredObjectSigner = (path: string) => Promise<string>;

/** Rows per section per export page (bounds the id lists of one page). */
export const SUBJECT_EXPORT_MAX_MESSAGES = 20_000;
export const SUBJECT_EXPORT_MAX_ROWS = 5_000;
/**
 * Byte budget of one export page (rows as sent; the envelope is tiny).
 * What does not fit continues on the next page.
 */
export const SUBJECT_EXPORT_MAX_BYTES = 25 * 1024 * 1024;
/**
 * Allowance for an attachment's signed download URL, which replaces its
 * stored key in the response (a presigned S3 URL is well under this).
 */
const SIGNED_URL_MAX_BYTES = 4_096;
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
 * The records an export acts on, picked from the lookup's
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
 * A record that holds the identifier itself. Ids and non-identifying facts
 * only: the owner tells people apart in the inbox / leads pages.
 */
export interface SubjectCandidate {
  kind: (typeof SUBJECT_CANDIDATE_KINDS)[number];
  id: string;
  matchedBy: "id" | "email" | "phone" | "handoffEmail";
  channel: string | null;
  createdAt: Date;
}

const ID_LOOKUPS: ReadonlySet<SubjectLookupType> = new Set<SubjectLookupType>([
  "contactId",
  "conversationId",
]);

/**
 * The lookup's candidates, workspace-filtered. By id: exactly that record.
 * By email / phone: only records that hold the identifier themselves (a
 * contact, a lead, a conversation's handoff email), never a record reached
 * through one of them.
 */
export async function findCandidates(
  exec: Executor,
  workspaceId: string,
  lookup: SubjectLookup,
): Promise<SubjectCandidate[]> {
  const value = lookup.value.trim();
  const contactFields = {
    id: contact.id,
    channel: contact.channel,
    createdAt: contact.createdAt,
  };
  const conversationFields = {
    id: conversation.id,
    channel: conversation.channel,
    createdAt: conversation.createdAt,
  };
  if (lookup.type === "contactId") {
    const rows = await exec
      .select(contactFields)
      .from(contact)
      .where(and(eq(contact.workspaceId, workspaceId), eq(contact.id, value)));
    return rows.map((row) => ({ kind: "contact", matchedBy: "id", ...row }));
  }
  if (lookup.type === "conversationId") {
    const rows = await exec
      .select(conversationFields)
      .from(conversation)
      .where(
        and(
          eq(conversation.workspaceId, workspaceId),
          eq(conversation.id, value),
        ),
      );
    return rows.map((row) => ({
      kind: "conversation",
      matchedBy: "id",
      ...row,
    }));
  }

  const isEmail = lookup.type === "email";
  const keys = isEmail
    ? [normalizeSubjectEmail(value)]
    : phoneDigitCandidates(value);
  if (keys.length === 0) return [];
  const matchedBy: SubjectCandidate["matchedBy"] = isEmail ? "email" : "phone";
  const contacts = await exec
    .select(contactFields)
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
    .select({ id: lead.id, channel: lead.source, createdAt: lead.createdAt })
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
        .select(conversationFields)
        .from(conversation)
        .where(
          and(
            eq(conversation.workspaceId, workspaceId),
            anyOf(handoffEmailOf(), keys),
          ),
        )
    : [];

  return [
    ...contacts.map((row) => ({
      kind: "contact" as const,
      matchedBy,
      ...row,
    })),
    ...leads.map((row) => ({ kind: "lead" as const, matchedBy, ...row })),
    ...handoffs.map((row) => ({
      kind: "conversation" as const,
      matchedBy: "handoffEmail" as const,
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
      // By id: exactly that record (or nothing).
      return {
        candidates,
        selection: {
          contactIds: of("contact"),
          conversationIds: of("conversation"),
          leadIds: of("lead"),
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
 * them only (see `SubjectSelection`), each one inside this workspace.
 */
/**
 * A record reached through its conversation belongs to that thread's
 * person only when it names no contact or the thread's own contact: a lead
 * or appointment that names someone else stays out.
 */
function sameContactAsThread(
  workspaceId: string,
  contactId: Column,
  conversationId: Column,
): SQL {
  return sql`(${contactId} is null or ${contactId} in (select c.contact_id from conversation c where c.id = ${conversationId} and c.workspace_id = ${workspaceId}))`;
}

export async function scopeOf(
  exec: Executor,
  workspaceId: string,
  selection: SubjectSelection,
): Promise<SubjectScope> {
  const picked = await exec
    .select({ id: conversation.id })
    .from(conversation)
    .where(
      and(
        eq(conversation.workspaceId, workspaceId),
        inIds(conversation.id, selection.conversationIds),
      ),
    );
  const conversations = new Set(picked.map((row) => row.id));
  const contactRows = await exec
    .select({ id: contact.id })
    .from(contact)
    .where(
      and(
        eq(contact.workspaceId, workspaceId),
        inIds(contact.id, selection.contactIds),
      ),
    );
  const contacts = contactRows.map((row) => row.id);
  if (contacts.length > 0) {
    const threads = await exec
      .select({ id: conversation.id })
      .from(conversation)
      .where(
        and(
          eq(conversation.workspaceId, workspaceId),
          anyOf(conversation.contactId, contacts),
        ),
      );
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
          and(
            inIds(lead.conversationId, [...conversations]),
            sameContactAsThread(
              workspaceId,
              lead.contactId,
              lead.conversationId,
            ),
          ),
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
          and(
            inIds(appointmentRequest.conversationId, [...conversations]),
            sameContactAsThread(
              workspaceId,
              appointmentRequest.contactId,
              appointmentRequest.conversationId,
            ),
          ),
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

/**
 * Messages carry no workspace column: they are scoped through their
 * conversation's workspace explicitly, never by the id list alone.
 */
function messagesOf(workspaceId: string, conversationIds: string[]): SQL {
  return sql`${inIds(message.conversationId, conversationIds)} and ${message.conversationId} in (select ${conversation.id} from ${conversation} where ${conversation.workspaceId} = ${workspaceId})`;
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
    countWhere(exec, message, messagesOf(workspaceId, scope.conversationIds)),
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
 * candidates and needs `select` before counts are given.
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
  /** Reference columns, checked against this workspace (`ownReferences`). */
  refs?: Partial<Record<string, RefTarget>>;
  where: SQL | undefined;
  /** Stable order, ending in the id. */
  order: PgColumn[];
  /** Rows strictly after the anchor row in `order`. */
  after: (anchor: string) => SQL;
  /** Row cap per page (keeps id lists bounded). */
  maxRows: number;
  /** The anchor row must still exist (order is not by id alone). */
  anchorRequired: boolean;
  /** Bytes a row gains in the response (an attachment's signed URL). */
  extraBytesPerRow: number;
}

/**
 * A section's exported columns of one row, as the JSON object the response
 * carries (field names included), so a page's size is measured as sent.
 */
function projection(spec: SectionSpec): SQL {
  return sql`json_build_object(${sql.join(
    Object.entries(spec.columns).map(
      ([name, column]) => sql`${name}::text, ${column}`,
    ),
    sql`, `,
  )})`;
}

/**
 * Count + content hash of every section's exported rows: a continuation
 * page whose sections gained, lost or changed any exported row is refused.
 * Row ids are random, so without it a row inserted between pages could
 * sort before the anchor and be skipped. It costs one pass over this one
 * person's rows, and only paged exports pay it (see `exportSubject`).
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
        // Exported content, not just ids: an edit to a delivered field also
        // counts; a column the export leaves out does not.
        h: sql<string>`coalesce(md5(string_agg(md5(${projection(spec)}::text), ',' order by ${spec.id})), '')`,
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

function exportChanged(): HttpException {
  return new HttpException(HttpStatusCode.CONFLICT, {
    code: "privacy.export_changed",
    message: "The subject's records changed; start the export again",
  });
}

const REF_TABLES = {
  agent,
  channelConnection,
  contact,
  conversation,
  dataSource,
} as const;

type RefTarget = keyof typeof REF_TABLES | "message";

/**
 * Keeps a reference column's value only when the row it points at is in
 * this workspace (a message: through its conversation), else null. Some
 * links are not tenant-qualified in the schema yet, and a foreign
 * workspace's id must never appear in this export.
 */
async function ownReferences(
  exec: Executor,
  workspaceId: string,
  rows: Record<string, unknown>[],
  refs: SectionSpec["refs"] = {},
): Promise<void> {
  for (const [field, target] of Object.entries(refs)) {
    if (!target) continue;
    const ids = rows
      .map((row) => row[field])
      .filter((value): value is string => typeof value === "string");
    if (ids.length === 0) continue;
    let own: { id: string }[];
    if (target === "message") {
      own = await exec
        .select({ id: message.id })
        .from(message)
        .innerJoin(conversation, eq(conversation.id, message.conversationId))
        .where(
          and(
            eq(conversation.workspaceId, workspaceId),
            anyOf(message.id, ids),
          ),
        );
    } else {
      const table = REF_TABLES[target];
      own = await exec
        .select({ id: table.id })
        .from(table)
        .where(and(eq(table.workspaceId, workspaceId), anyOf(table.id, ids)));
    }
    const owned = new Set(own.map((row) => row.id));
    for (const row of rows) {
      const value = row[field];
      if (typeof value === "string" && !owned.has(value)) row[field] = null;
    }
  }
}

function sectionSpecs(workspaceId: string, scope: SubjectScope): SectionSpec[] {
  const byId = (
    name: ExportSection,
    table: PgTable,
    id: PgColumn,
    columns: Record<string, PgColumn>,
    where: SQL | undefined,
    refs?: SectionSpec["refs"],
  ): SectionSpec => ({
    name,
    table,
    id,
    columns,
    where,
    refs,
    order: [id],
    after: (anchor) => gt(id, anchor),
    maxRows: SUBJECT_EXPORT_MAX_ROWS,
    anchorRequired: false,
    extraBytesPerRow: name === "attachments" ? SIGNED_URL_MAX_BYTES : 0,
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
        // Not `metadata`: capture internals (message ids) and whatever the
        // embedding site sent, not attributable to this person.
        createdAt: lead.createdAt,
        updatedAt: lead.updatedAt,
      },
      and(eq(lead.workspaceId, workspaceId), inIds(lead.id, scope.leadIds)),
      { conversationId: "conversation", contactId: "contact" },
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
      { conversationId: "conversation", contactId: "contact" },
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
      { connectionId: "channelConnection" },
    ),
    byId(
      "conversations",
      conversation,
      conversation.id,
      {
        id: conversation.id,
        agentId: conversation.agentId,
        contactId: conversation.contactId,
        // Not `visitorId`: an internal thread key (a WhatsApp one embeds
        // connection and contact ids).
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
      { agentId: "agent", contactId: "contact" },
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
      { messageId: "message" },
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
      { resolvedSourceId: "dataSource" },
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
      { messageId: "message" },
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
        // Not `metadata`: internal links (reply targets, directive
        // outcomes, notices) that are not the subject's data.
        createdAt: message.createdAt,
      },
      where: messagesOf(workspaceId, conversations),
      // Chronological per conversation; the anchor is compared as a row
      // tuple in SQL (no timestamp round trip through JS).
      order: [message.conversationId, message.createdAt, message.id],
      after: (anchor) =>
        sql`(${message.conversationId}, ${message.createdAt}, ${message.id}) > (select a.conversation_id, a.created_at, a.id from message a join conversation ac on ac.id = a.conversation_id where a.id = ${anchor} and ac.workspace_id = ${workspaceId})`,
      maxRows: SUBJECT_EXPORT_MAX_MESSAGES,
      anchorRequired: true,
      extraBytesPerRow: 0,
    },
    {
      name: "toolInvocations",
      table: toolInvocation,
      id: toolInvocation.id,
      columns: {
        id: toolInvocation.id,
        conversationId: toolInvocation.conversationId,
        status: toolInvocation.status,
        // That a tool ran in the subject's conversation, not its arguments
        // or result: staff can call a tool with any arguments on a thread,
        // and a result is an upstream system's response; neither is
        // attributable to this person.
        createdAt: toolInvocation.createdAt,
      },
      where: and(
        eq(toolInvocation.workspaceId, workspaceId),
        inIds(toolInvocation.conversationId, conversations),
      ),
      order: [toolInvocation.createdAt, toolInvocation.id],
      after: (anchor) =>
        sql`(${toolInvocation.createdAt}, ${toolInvocation.id}) > (select a.created_at, a.id from tool_invocation a where a.id = ${anchor} and a.workspace_id = ${workspaceId})`,
      maxRows: SUBJECT_EXPORT_MAX_ROWS,
      anchorRequired: true,
      extraBytesPerRow: 0,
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
      // Only a paged export needs the fingerprint (a one-page export, the
      // usual case, never hashes its rows).
      let fingerprint: string | null = null;
      if (cursor) {
        fingerprint = await sectionsFingerprint(tx, specs);
        if (cursor.scope !== digest || cursor.fingerprint !== fingerprint) {
          throw exportChanged();
        }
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
            bytes: sql<number>`octet_length(${projection(spec)}::text) + ${spec.extraBytesPerRow}`,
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
          await ownReferences(tx, workspaceId, data[spec.name], spec.refs);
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
              fingerprint:
                fingerprint ?? (await sectionsFingerprint(tx, specs)),
              after,
            })
          : null;
      return { selection, counts, data, next };
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );

  if (!page) return null;

  const { selection, counts, data, next } = page;
  try {
    data.attachments = await Promise.all(
      data.attachments.map(async ({ storagePath, ...row }) => ({
        ...row,
        downloadUrl:
          typeof storagePath === "string" &&
          isAttachmentKeyOf(workspaceId, row, storagePath)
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
      // Which person: the picked record ids (opaque ids, never the typed
      // email or phone).
      subject: {
        contactIds: [...selection.contactIds].sort(),
        conversationIds: [...selection.conversationIds].sort(),
        leadIds: [...selection.leadIds].sort(),
      },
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

/**
 * An attachment's own object key, exactly as uploads write it
 * (`uploadConversationAttachment`):
 * `workspaces/<workspace>/conversations/<conversation>/attachments/<id>.<ext>`.
 * Defence in depth: a row whose key names another workspace, thread or
 * attachment gets no download URL, so a mislinked row never hands out
 * someone else's file.
 */
export function isAttachmentKeyOf(
  workspaceId: string,
  row: { id?: unknown; conversationId?: unknown },
  path: string,
): boolean {
  if (typeof row.id !== "string" || typeof row.conversationId !== "string") {
    return false;
  }
  const prefix = `workspaces/${workspaceId}/conversations/${row.conversationId}/attachments/${row.id}.`;
  return (
    path.startsWith(prefix) &&
    /^[a-z0-9]{1,10}$/i.test(path.slice(prefix.length))
  );
}
