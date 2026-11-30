/**
 * Durable email outbox for appointment notices (issue #211).
 *
 * The notice message row is the outbox entry: `notifyCustomerOfAppointment`
 * stores it `pending` with `next_attempt_at = now` in the staff action's
 * transaction. Every send, the API's right-after-commit attempt and the
 * worker sweep alike, goes through `processNextNoticeEmail`:
 *
 * 1. claim, in a short transaction: lock one due row (`FOR UPDATE SKIP
 *    LOCKED`), settle it as `failed` without sending when it is exhausted,
 *    too old, superseded by a newer notice or has no address any more;
 *    otherwise bump `delivery_attempts`, move `next_attempt_at` ahead by
 *    `EMAIL_LEASE_MS` (the attempt's lease) and commit;
 * 2. send, outside any transaction, renewing the lease every
 *    `EMAIL_HEARTBEAT_MS` until the send settles, so a slow send is never
 *    claimed again while it runs (like the ingestion job heartbeat);
 * 3. record: `sent`; or, after the last attempt, `failed` (staff see it in
 *    the inbox); a failure before that stays `pending`, due again after the
 *    backoff. Lease and retry writes are fenced by the attempt number.
 *
 * Delivery is at least once: if the process dies after the mail server
 * accepted the message but before `sent` is written, the lease ends and the
 * next claim sends it again.
 *
 * Rolling deploy: a notice stored by an older API instance has no
 * `next_attempt_at` and is due at once. Both versions honour each other's
 * claim: a claim here also stamps the older `emailClaimedAt` (renewed by the
 * heartbeat), and a fresh `emailClaimedAt` stamped by an older instance
 * (held for `LEGACY_CLAIM_TTL_SECONDS`) keeps the row from being claimed.
 */
import { and, desc, eq, sql } from "@workspace/db";
import {
  appointmentRequest,
  contact,
  conversation,
  dbClockUtc,
  lead,
  message,
} from "@workspace/db/schema";
import { db } from "@workspace/db/server";
import { isEmailConfigured, sendEmail } from "@workspace/email/server";
import { logger } from "@workspace/shared/logger";

import type { AuditTx } from "../audit/service";

export const MAX_EMAIL_ATTEMPTS = 5;
/** Wait before the second attempt after a failed send; doubles after. */
export const EMAIL_RETRY_BASE_MS = 2 * 60_000;
const EMAIL_RETRY_MAX_MS = 60 * 60_000;
/** An attempt owns its row this long past its last heartbeat. */
export const EMAIL_LEASE_MS = 2 * 60_000;
const EMAIL_HEARTBEAT_MS = 30_000;
/** A notice older than this is not emailed any more: it would arrive stale. */
export const EMAIL_MAX_AGE_MS = 24 * 60 * 60_000;
/** The pre-outbox send claim's TTL (rolling deploy only). */
const LEGACY_CLAIM_TTL_SECONDS = 300;
const SWEEP_BATCH = 20;
const DEFAULT_LOCALE = "en";

type Executor = AuditTx | typeof db;

export interface NoticeEmailDependencies {
  /** Defaults to the mail provider (`sendEmail`, appointment-notice template). */
  send?: (email: { to: string; locale: string; body: string }) => Promise<void>;
  /** Defaults to `isEmailConfigured`. */
  isConfigured?: () => boolean;
  /** Lease renewal interval while a send runs (tests). */
  heartbeatMs?: number;
}

export type NoticeEmailResult = "sent" | "retry" | "failed";

export interface NoticeEmailOutcome {
  messageId: string;
  result: NoticeEmailResult;
}

/** Wait before the next attempt after attempt number `attempt` failed. */
export function noticeEmailBackoffMs(attempt: number): number {
  return Math.min(
    EMAIL_RETRY_BASE_MS * 2 ** Math.max(0, attempt - 1),
    EMAIL_RETRY_MAX_MS,
  );
}

/** What a notice tells the customer: the appointment's status and time. */
export function appointmentNoticeKey(
  appointmentId: string,
  status: string,
  at: Date | null,
): string {
  return `${appointmentId}:${status}:${at?.toISOString() ?? ""}`;
}

/** The contact's email, else the conversation's latest lead email. */
export async function customerEmail(
  executor: Executor,
  workspaceId: string,
  appt: { conversationId: string; contactId: string | null },
): Promise<string | null> {
  if (appt.contactId) {
    const [row] = await executor
      .select({ email: contact.email })
      .from(contact)
      .where(
        and(
          eq(contact.id, appt.contactId),
          eq(contact.workspaceId, workspaceId),
        ),
      )
      .limit(1);
    if (row?.email?.trim()) return row.email.trim();
  }
  const [row] = await executor
    .select({ email: lead.email })
    .from(lead)
    .where(
      and(
        eq(lead.conversationId, appt.conversationId),
        eq(lead.workspaceId, workspaceId),
        sql`${lead.email} is not null`,
      ),
    )
    .orderBy(desc(lead.updatedAt))
    .limit(1);
  return row?.email?.trim() || null;
}

interface ClaimedEmail {
  messageId: string;
  attempt: number;
  to: string;
  body: string;
  locale: string;
}

type Claim =
  | { kind: "send"; email: ClaimedEmail }
  | { kind: "settled"; outcome: NoticeEmailOutcome };

/**
 * Sends at most one due notice email: the given message, else the oldest due
 * one (optionally in one workspace). Null when nothing is due and free, or
 * email is not configured (rows then wait, attempts unspent).
 */
export async function processNextNoticeEmail(
  options: { messageId?: string; workspaceId?: string } = {},
  deps: NoticeEmailDependencies = {},
): Promise<NoticeEmailOutcome | null> {
  if (!(deps.isConfigured ?? isEmailConfigured)()) return null;
  const claim = await claimNoticeEmail(options);
  if (!claim) return null;
  if (claim.kind === "settled") return claim.outcome;

  const { email } = claim;
  const owned = and(
    eq(message.id, email.messageId),
    eq(message.deliveryStatus, "pending"),
    eq(message.deliveryAttempts, email.attempt),
  );
  // Keep the lease while the send runs: a slow server never lets another
  // claim send the same notice in parallel. A renewal never shortens the
  // row's wait, and every one has landed before the result is recorded.
  let renewing: Promise<void> = Promise.resolve();
  const heartbeat = setInterval(() => {
    // Chained: renewals land in order and all have landed once awaited.
    renewing = renewing.then(() =>
      db
        .update(message)
        .set({
          nextAttemptAt: sql`greatest(${message.nextAttemptAt}, ${leaseUntil(EMAIL_LEASE_MS)})`,
          metadata: markClaimed(),
        })
        .where(owned)
        .then(
          () => undefined,
          (error: unknown) => {
            logger.warn(
              {
                errorName: error instanceof Error ? error.name : "Error",
                messageId: email.messageId,
              },
              "Appointment notice email lease renewal failed",
            );
          },
        ),
    );
  }, deps.heartbeatMs ?? EMAIL_HEARTBEAT_MS);
  let sendError: { error: unknown } | null = null;
  try {
    await (deps.send ?? sendNoticeTemplate)(email);
  } catch (error) {
    sendError = { error };
  } finally {
    clearInterval(heartbeat);
    await renewing;
  }

  if (sendError) {
    const last = email.attempt >= MAX_EMAIL_ATTEMPTS;
    const { error } = sendError;
    logger.warn(
      {
        errorName: error instanceof Error ? error.name : "Error",
        messageId: email.messageId,
        attempt: email.attempt,
        final: last,
      },
      "Appointment notice email failed",
    );
    if (last) {
      await failNotice(db, email.messageId, "send_failed", email.attempt);
      return { messageId: email.messageId, result: "failed" };
    }
    await db
      .update(message)
      .set({
        nextAttemptAt: leaseUntil(noticeEmailBackoffMs(email.attempt)),
        metadata: markClaimed(noticeEmailBackoffMs(email.attempt)),
      })
      .where(owned);
    return { messageId: email.messageId, result: "retry" };
  }

  // Sent stays sent: a late success still wins over a newer claim.
  await db
    .update(message)
    .set({
      deliveryStatus: "sent",
      nextAttemptAt: null,
      metadata: sql`jsonb_set(${message.metadata}, '{appointmentNotice,outcome}', ${JSON.stringify({ deliveredTo: "email", notReached: null })}::jsonb)`,
    })
    .where(
      and(
        eq(message.id, email.messageId),
        eq(message.deliveryStatus, "pending"),
      ),
    );
  return { messageId: email.messageId, result: "sent" };
}

/** Worker pass: sends due notice emails until none is left or the batch ends. */
export async function sweepNoticeEmails(
  options: { workspaceId?: string; limit?: number } = {},
  deps: NoticeEmailDependencies = {},
): Promise<Record<NoticeEmailResult, number>> {
  const counts: Record<NoticeEmailResult, number> = {
    sent: 0,
    retry: 0,
    failed: 0,
  };
  for (let i = 0; i < (options.limit ?? SWEEP_BATCH); i += 1) {
    const outcome = await processNextNoticeEmail(
      { workspaceId: options.workspaceId },
      deps,
    );
    if (!outcome) break;
    counts[outcome.result] += 1;
  }
  return counts;
}

async function claimNoticeEmail(options: {
  messageId?: string;
  workspaceId?: string;
}): Promise<Claim | null> {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select({
        id: message.id,
        content: message.content,
        metadata: message.metadata,
        attempts: message.deliveryAttempts,
        createdAt: message.createdAt,
        conversationId: message.conversationId,
        workspaceId: conversation.workspaceId,
        tooOld: sql<boolean>`${message.createdAt} < ${dbClockUtc()} - make_interval(secs => ${EMAIL_MAX_AGE_MS / 1000})`,
      })
      .from(message)
      .innerJoin(conversation, eq(conversation.id, message.conversationId))
      .where(
        and(
          eq(message.deliveryStatus, "pending"),
          sql`(${message.nextAttemptAt} <= ${dbClockUtc()} or (${message.nextAttemptAt} is null and ${message.metadata} -> 'appointmentNotice' ->> 'channel' = 'email'))`,
          // An older API instance's send claim (rolling deploy) is honoured.
          sql`(coalesce((${message.metadata} -> 'appointmentNotice' ->> 'emailClaimedAt')::timestamptz, '-infinity') < now() - make_interval(secs => ${LEGACY_CLAIM_TTL_SECONDS}) or ${message.metadata} -> 'appointmentNotice' ->> 'emailClaimedAt' = ${message.metadata} -> 'appointmentNotice' ->> 'outboxClaimedAt')`,
          options.messageId ? eq(message.id, options.messageId) : undefined,
          options.workspaceId
            ? eq(conversation.workspaceId, options.workspaceId)
            : undefined,
        ),
      )
      .orderBy(
        sql`coalesce(${message.nextAttemptAt}, ${message.createdAt})`,
        message.id,
      )
      .limit(1)
      .for("update", { of: message, skipLocked: true });
    if (!row) return null;

    const settle = async (code: string): Promise<Claim> => {
      await failNotice(tx, row.id, code);
      return {
        kind: "settled",
        outcome: { messageId: row.id, result: "failed" },
      };
    };
    const notice = row.metadata?.appointmentNotice as
      | {
          appointmentRequestId?: string;
          channel?: string;
          language?: string;
          key?: string;
        }
      | undefined;
    if (notice?.channel !== "email" || !notice.appointmentRequestId) {
      return settle("not_an_email_notice");
    }
    // A crash during the last attempt: its lease ended, nothing is left.
    if (row.attempts >= MAX_EMAIL_ATTEMPTS) return settle("send_failed");
    if (row.tooOld) return settle("stale_pending");

    // Only the latest notice for the appointment goes out: confirm(T) still
    // retrying must not reach the customer after a later reschedule(T2).
    const [latest] = await tx
      .select({ id: message.id })
      .from(message)
      .where(
        and(
          eq(message.conversationId, row.conversationId),
          sql`${message.metadata} -> 'appointmentNotice' ->> 'appointmentRequestId' = ${notice.appointmentRequestId}`,
        ),
      )
      .orderBy(desc(message.createdAt), desc(message.id))
      .limit(1);
    if (latest?.id !== row.id) return settle("superseded");

    const [appt] = await tx
      .select({
        contactId: appointmentRequest.contactId,
        status: appointmentRequest.status,
        confirmedAt: appointmentRequest.confirmedAt,
      })
      .from(appointmentRequest)
      .where(
        and(
          eq(appointmentRequest.id, notice.appointmentRequestId),
          eq(appointmentRequest.workspaceId, row.workspaceId),
        ),
      )
      .limit(1);
    // The appointment changed since (e.g. cancelled while email was off, so
    // no newer notice exists): this one would tell the customer the past.
    if (
      !appt ||
      appointmentNoticeKey(
        notice.appointmentRequestId,
        appt.status,
        appt.confirmedAt,
      ) !== notice.key
    ) {
      return settle("superseded");
    }

    // The address is read at send time, never stored on the message.
    const to = await customerEmail(tx, row.workspaceId, {
      conversationId: row.conversationId,
      contactId: appt.contactId,
    });
    if (!to) return settle("no_address");

    const attempt = row.attempts + 1;
    await tx
      .update(message)
      .set({
        deliveryAttempts: attempt,
        nextAttemptAt: leaseUntil(EMAIL_LEASE_MS),
        metadata: markClaimed(),
      })
      .where(eq(message.id, row.id));
    return {
      kind: "send",
      email: {
        messageId: row.id,
        attempt,
        to,
        body: row.content,
        locale: notice.language ?? DEFAULT_LOCALE,
      },
    };
  });
}

/**
 * Marks a notice `failed` (the inbox shows it) with the reason. With
 * `attempt`, only while that attempt still owns the row.
 */
async function failNotice(
  executor: Executor,
  messageId: string,
  code: string,
  attempt?: number,
): Promise<void> {
  const deliveryError = {
    code,
    message: "The appointment notice email could not be sent",
    providerCode: null,
    source: "system",
    at: new Date().toISOString(),
  };
  const outcome = { deliveredTo: null, notReached: "send_failed" };
  await executor
    .update(message)
    .set({
      deliveryStatus: "failed",
      nextAttemptAt: null,
      metadata: sql`jsonb_set(coalesce(${message.metadata}, '{}'::jsonb) || jsonb_build_object('deliveryError', ${JSON.stringify(deliveryError)}::jsonb), '{appointmentNotice,outcome}', ${JSON.stringify(outcome)}::jsonb)`,
    })
    .where(
      and(
        eq(message.id, messageId),
        eq(message.deliveryStatus, "pending"),
        attempt === undefined
          ? undefined
          : eq(message.deliveryAttempts, attempt),
      ),
    );
}

/**
 * Stamps the legacy claim field too, so an older API instance (rolling
 * deploy) sees the row as being sent; `outboxClaimedAt` holds the same value,
 * which is how this outbox tells its own stamp from an older instance's.
 * A retry stamps the end of its backoff, so an older instance does not send
 * (or fail) the notice early either.
 */
const markClaimed = (aheadMs = 0) =>
  sql`jsonb_set(jsonb_set(${message.metadata}, '{appointmentNotice,emailClaimedAt}', to_jsonb((now() + make_interval(secs => ${aheadMs / 1000}))::text)), '{appointmentNotice,outboxClaimedAt}', to_jsonb((now() + make_interval(secs => ${aheadMs / 1000}))::text))`;

/** The database clock (UTC) `ms` from now. */
const leaseUntil = (ms: number) =>
  sql`${dbClockUtc()} + make_interval(secs => ${ms / 1000})`;

async function sendNoticeTemplate(email: {
  to: string;
  locale: string;
  body: string;
}): Promise<void> {
  await sendEmail({
    to: email.to,
    template: "appointment-notice",
    locale: email.locale,
    variables: { body: email.body },
  });
}
