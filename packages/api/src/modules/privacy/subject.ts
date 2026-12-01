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
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from "node:crypto";
import * as z from "zod";

import { and, count, eq, gt, isNull, or, sql } from "@workspace/db";
import {
  appointmentRequest,
  contact,
  conversation,
  lead,
  message,
  messageAttachment,
  messageFeedback,
  whatsappOptOut,
} from "@workspace/db/schema";
import { db } from "@workspace/db/server";
import { HttpStatusCode } from "@workspace/shared/constants";
import { generateId, HttpException } from "@workspace/shared/utils";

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
}

/** Rows per section per export page (bounds the id lists of one page). */
export const SUBJECT_EXPORT_MAX_MESSAGES = 20_000;
export const SUBJECT_EXPORT_MAX_ROWS = 5_000;
/**
 * Byte budget of one export page (rows as sent; the envelope is tiny).
 * What does not fit continues on the next page.
 */
export const SUBJECT_EXPORT_MAX_BYTES = 25 * 1024 * 1024;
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
  let digits = normalized.replace(/^\+/, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  const out = new Set([digits]);
  if (/^05\d{8}$/.test(digits)) out.add(`966${digits.slice(1)}`);
  if (/^9665\d{8}$/.test(digits)) out.add(`0${digits.slice(3)}`);
  return [...out];
}

/**
 * A stored phone as ASCII digits, without a leading `+` / `00` (see above),
 * by the same rule as `normalizePhone` for typed ones: Arabic-Indic and
 * Persian digits mapped, spaces / dashes / dots / brackets dropped, then
 * only `+` and 7-20 digits allowed. Anything else (an extension, a note)
 * matches nothing, so `05… ext 89` never reads as a longer number.
 */
function digitsOf(column: typeof contact.phone | typeof lead.phone) {
  const compact = sql`regexp_replace(translate(coalesce(${column}, ''), '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹', '01234567890123456789'), '[[:space:]().-]', '', 'g')`;
  return sql<
    string | null
  >`case when ${compact} ~ '^[+]?[0-9]{7,20}$' then regexp_replace(regexp_replace(${compact}, '^[+]', ''), '^00', '') end`;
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
            // Contactless threads only: a handoff email is typed by whoever
            // chats, so it never vouches for a thread with a known contact.
            isNull(conversation.contactId),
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
 * A contactless thread has one visitor: its rows that name no contact are
 * that visitor's. A row naming a contact comes only through that contact.
 */
function contactlessOnThread(
  workspaceId: string,
  contactId: Column,
  conversationId: Column,
  conversationIds: string[],
): SQL {
  return sql`(${contactId} is null and ${inIds(conversationId, conversationIds)} and ${conversationId} in (select c.id from conversation c where c.workspace_id = ${workspaceId} and c.contact_id is null))`;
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
          contactlessOnThread(
            workspaceId,
            lead.contactId,
            lead.conversationId,
            [...conversations],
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
          contactlessOnThread(
            workspaceId,
            appointmentRequest.contactId,
            appointmentRequest.conversationId,
            [...conversations],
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
 * What the visitor exchanged in the visible thread: their own messages, and
 * assistant / staff replies that went out (not still pending or failed),
 * never an empty turn.
 * Internal staff notes (`note`) and state events (`system`) are staff-only
 * and never exported.
 */
function visibleToVisitor(): SQL {
  return sql`btrim(${message.content}) <> '' and (${message.senderType} = 'visitor' or (${message.senderType} in ('agent', 'human') and ${message.deliveryStatus} not in ('pending', 'failed')))`;
}

/**
 * Messages carry no workspace column: they are scoped through their
 * conversation's workspace explicitly, never by the id list alone.
 */
/**
 * Attachments on a message the subject saw (see `visibleToVisitor`): an
 * upload staff made on the thread without sending it stays out.
 */
function attachmentsOf(workspaceId: string, conversationIds: string[]): SQL {
  return sql`${eq(messageAttachment.workspaceId, workspaceId)} and ${inIds(messageAttachment.conversationId, conversationIds)} and ${messageAttachment.messageId} in (select ${message.id} from ${message} where ${messagesOf(workspaceId, conversationIds)})`;
}

function messagesOf(workspaceId: string, conversationIds: string[]): SQL {
  return sql`${inIds(message.conversationId, conversationIds)} and ${visibleToVisitor()} and ${message.conversationId} in (select ${conversation.id} from ${conversation} where ${conversation.workspaceId} = ${workspaceId})`;
}

async function countWhere(
  exec: Executor,
  table:
    | typeof message
    | typeof messageAttachment
    | typeof messageFeedback
    | typeof whatsappOptOut,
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
  const [messages, attachments, feedback, whatsappOptOuts] = await Promise.all([
    countWhere(exec, message, messagesOf(workspaceId, scope.conversationIds)),
    countWhere(
      exec,
      messageAttachment,
      attachmentsOf(workspaceId, scope.conversationIds),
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

/** Export sections, in page order: personal records first, bulk last. */
export const SUBJECT_EXPORT_SECTIONS = [
  "contacts",
  "leads",
  "appointments",
  "whatsappOptOuts",
  "conversations",
  "feedback",
  "attachments",
  "messages",
] as const satisfies readonly (keyof SubjectCounts)[];

export type ExportSection = (typeof SUBJECT_EXPORT_SECTIONS)[number];

const PROVIDED = "the subject provided it";
const SAW = "the subject saw it";
const REF = "links this row to another row of this export";

/**
 * The only fields an export file carries, per section, each with why it is
 * the subject's: they provided it or they saw it. Anything else a row holds
 * (staff notes, triage state, internal keys, links) is dropped, whatever
 * the query selects (`allowedFields`).
 */
export const EXPORTED_FIELDS = {
  contacts: {
    id: REF,
    name: PROVIDED,
    email: PROVIDED,
    phone: PROVIDED,
    channel: "the channel they used",
    createdAt: "when they first reached out",
    updatedAt: "when their details last changed",
  },
  leads: {
    id: REF,
    contactId: REF,
    conversationId: `${REF} (a picked contact's lead, or a contactless thread's)`,
    name: PROVIDED,
    email: PROVIDED,
    phone: PROVIDED,
    company: PROVIDED,
    interest: PROVIDED,
    source: "the channel they used",
    createdAt: "when they submitted it",
    updatedAt: "when it last changed",
  },
  appointments: {
    id: REF,
    contactId: REF,
    conversationId: REF,
    service: PROVIDED,
    requestedAt: PROVIDED,
    requestedTimeText: PROVIDED,
    timezone: PROVIDED,
    status: `${SAW} (customer-visible states only)`,
    createdAt: "when they asked",
  },
  whatsappOptOuts: {
    id: REF,
    contactId: REF,
    optedOut: PROVIDED,
    keyword: PROVIDED,
    eventAt: "when they sent it",
    createdAt: "when it was recorded",
    updatedAt: "when it last changed",
  },
  conversations: {
    id: REF,
    contactId: REF,
    channel: "the channel they used",
    title: SAW,
    escalatedTo: `${PROVIDED} (only when it is one of their own emails)`,
    csatRating: PROVIDED,
    csatAt: "when they rated",
    createdAt: "when they started it",
  },
  feedback: {
    id: REF,
    conversationId: REF,
    messageId: REF,
    rating: PROVIDED,
    comment: PROVIDED,
    createdAt: "when they rated",
  },
  attachments: {
    id: REF,
    conversationId: REF,
    messageId: REF,
    filename: PROVIDED,
    mimeType: PROVIDED,
    sizeBytes: PROVIDED,
    sha256: "identifies the file they sent",
    createdAt: "when they sent it",
  },
  messages: {
    id: REF,
    conversationId: REF,
    senderType: SAW,
    content: `${PROVIDED} or ${SAW}`,
    deliveryStatus: SAW,
    createdAt: "when it was sent",
  },
} as const satisfies Record<ExportSection, Record<string, string>>;

/** Appointment states the customer is told about; others export as null. */
const CUSTOMER_APPOINTMENT_STATUSES: ReadonlySet<string> = new Set([
  "requested",
  "confirmed",
  "rescheduled",
  "cancelled",
]);

/**
 * The fields each section's query selects (a test keeps them equal to
 * `EXPORTED_FIELDS`).
 */
export function selectedFields(): Record<string, string[]> {
  const specs = sectionSpecs("", {
    contactIds: [],
    conversationIds: [],
    leadIds: [],
    appointmentIds: [],
  });
  return Object.fromEntries(
    specs.map((spec) => [spec.name, Object.keys(spec.columns)]),
  );
}

/** Keeps only a section's allowlisted fields (see `EXPORTED_FIELDS`). */
function allowedFields(
  section: ExportSection,
  rows: Record<string, unknown>[],
): Record<string, unknown>[] {
  const allowed = Object.keys(EXPORTED_FIELDS[section]);
  return rows.map((row) =>
    Object.fromEntries(allowed.map((field) => [field, row[field] ?? null])),
  );
}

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
const CURSOR_KEY_INFO = "wasil-export-cursor-aes-256-gcm-v2";
let cursorKey: Buffer | null = null;

function cursorKeyOf(): Buffer {
  cursorKey ??= deriveServerKey(CURSOR_KEY_SALT, CURSOR_KEY_INFO);
  return cursorKey;
}

/**
 * An opaque server-issued token: AES-256-GCM over the JSON payload
 * (base64url of iv | tag | ciphertext). Nothing in it is readable by the
 * holder (no staff id, no row anchors), and any edit fails the tag.
 */
function signToken(payload: object): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", cursorKeyOf(), iv);
  const body = Buffer.concat([
    cipher.update(JSON.stringify(payload), "utf8"),
    cipher.final(),
  ]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64url");
}

/** The token's JSON payload, or null if it was not issued by this server. */
function verifyToken(token: string): unknown {
  try {
    const raw = Buffer.from(token, "base64url");
    if (raw.length < 29) return null;
    const decipher = createDecipheriv(
      "aes-256-gcm",
      cursorKeyOf(),
      raw.subarray(0, 12),
    );
    decipher.setAuthTag(raw.subarray(12, 28));
    const json = Buffer.concat([
      decipher.update(raw.subarray(28)),
      decipher.final(),
    ]).toString("utf8");
    return JSON.parse(json);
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

type RefTarget = "contact" | "conversation" | "message";

/**
 * Keeps a reference column's value only when it points at a row of this
 * export (a picked contact, a thread in scope, a message the subject saw),
 * else null: never another person's or another workspace's id.
 */
async function ownReferences(
  exec: Executor,
  workspaceId: string,
  scope: SubjectScope,
  rows: Record<string, unknown>[],
  refs: SectionSpec["refs"] = {},
): Promise<void> {
  for (const [field, target] of Object.entries(refs)) {
    if (!target) continue;
    const ids = rows
      .map((row) => row[field])
      .filter((value): value is string => typeof value === "string");
    if (ids.length === 0) continue;
    let kept: Set<string>;
    if (target === "message") {
      const visible = await exec
        .select({ id: message.id })
        .from(message)
        .where(
          and(
            messagesOf(workspaceId, scope.conversationIds),
            anyOf(message.id, ids),
          ),
        );
      kept = new Set(visible.map((row) => row.id));
    } else {
      kept = new Set(
        target === "contact" ? scope.contactIds : scope.conversationIds,
      );
    }
    for (const row of rows) {
      const value = row[field];
      if (typeof value === "string" && !kept.has(value)) row[field] = null;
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
        interest: lead.interest,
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
        status: appointmentRequest.status,
        createdAt: appointmentRequest.createdAt,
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
        contactId: conversation.contactId,
        // Not `visitorId`: an internal thread key (a WhatsApp one embeds
        // connection and contact ids).
        channel: conversation.channel,
        title: conversation.title,
        // The visitor's handoff email; a trailing ":unsubscribed" records
        // that they opted out of handoff emails. Not exported, as staff-only:
        // the escalation reason, the AI summary, staff notes on leads and
        // appointments, staff notifications, the internal knowledge-gap
        // queue, tool runs (staff can run tools on a thread), the last
        // activity time (internal events move it), and staff triage / routing
        // state (lead status, thread status and handling mode).
        escalatedTo: conversation.escalatedTo,
        csatRating: conversation.csatRating,
        csatAt: conversation.csatAt,
        createdAt: conversation.createdAt,
      },
      and(
        eq(conversation.workspaceId, workspaceId),
        inIds(conversation.id, conversations),
      ),
      { contactId: "contact" },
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
        // Metadata only: no storage key and no download URL (a URL would be
        // a bearer link). Files are fetched through the workspace's
        // authorized attachment routes.
        createdAt: messageAttachment.createdAt,
      },
      attachmentsOf(workspaceId, conversations),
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
 * null. Attachments are a manifest (metadata only, no storage key or URL),
 * never inlined. Returns null when nothing matches.
 */
export async function exportSubject(
  actor: PrivacyActor,
  lookup: SubjectLookup,
  options: {
    select?: SubjectSelection;
    continueFrom?: string;
    budgetBytes?: number;
  } = {},
): Promise<SubjectExport | null> {
  const { workspaceId } = actor;
  const { continueFrom } = options;
  const cursor = continueFrom
    ? readCursor(continueFrom, actor, lookup.type)
    : undefined;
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
            bytes: sql<number>`octet_length(${projection(spec)}::text)`,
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
          await ownReferences(
            tx,
            workspaceId,
            scope,
            data[spec.name],
            spec.refs,
          );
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
              // Fixed at the first page: a continuation never extends it.
              exp: cursor?.exp ?? Date.now() + EXPORT_CURSOR_TTL_MS,
              scope: digest,
              fingerprint:
                fingerprint ?? (await sectionsFingerprint(tx, specs)),
              after,
            })
          : null;
      // A handoff email is typed by whoever chats: it is exported only when
      // it is one of this person's own emails (a picked contact's, a
      // picked lead's, or the email looked up).
      const ownEmails = new Set<string>(
        lookup.type === "email" ? [normalizeSubjectEmail(lookup.value)] : [],
      );
      for (const row of [...data.contacts, ...data.leads]) {
        if (typeof row.email === "string") {
          ownEmails.add(normalizeSubjectEmail(row.email));
        }
      }
      if (data.conversations.length > 0) {
        const known = await tx
          .select({ email: sql<string | null>`lower(${contact.email})` })
          .from(contact)
          .where(
            and(
              eq(contact.workspaceId, workspaceId),
              inIds(contact.id, scope.contactIds),
            ),
          );
        const leadEmails = await tx
          .select({ email: sql<string | null>`lower(${lead.email})` })
          .from(lead)
          .where(
            and(
              eq(lead.workspaceId, workspaceId),
              inIds(lead.id, scope.leadIds),
            ),
          );
        for (const row of [...known, ...leadEmails]) {
          if (row.email) ownEmails.add(normalizeSubjectEmail(row.email));
        }
      }
      for (const row of data.conversations) {
        const raw = typeof row.escalatedTo === "string" ? row.escalatedTo : "";
        const email = normalizeSubjectEmail(raw.replace(/:unsubscribed$/, ""));
        if (!ownEmails.has(email)) row.escalatedTo = null;
      }
      for (const row of data.appointments) {
        if (!CUSTOMER_APPOINTMENT_STATUSES.has(String(row.status))) {
          row.status = null;
        }
      }
      for (const name of SUBJECT_EXPORT_SECTIONS) {
        data[name] = allowedFields(name, data[name]);
      }
      return { selection, counts, data, next };
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );

  if (!page) return null;

  const { selection, counts, data, next } = page;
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
