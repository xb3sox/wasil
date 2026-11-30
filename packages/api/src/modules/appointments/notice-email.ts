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
 *    otherwise bump `delivery_attempts` and move `next_attempt_at` ahead by
 *    the backoff (the claim's lease) and commit;
 * 2. send, outside any transaction, bounded by `EMAIL_SEND_TIMEOUT_MS`
 *    (shorter than the first backoff, so a slow send never overlaps the
 *    next claim);
 * 3. record: `sent`; or, after the last attempt, `failed` (staff see it in
 *    the inbox). A failure before that leaves the row `pending` and due again
 *    when the lease ends. Writes are fenced by the attempt number.
 *
 * Delivery is at least once: if the process dies after the mail server
 * accepted the message but before `sent` is written (or a timed-out send is
 * accepted late), the next claim sends it again.
 */
import { and, desc, eq, isNotNull, sql } from "@workspace/db";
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
/** Wait before the second attempt (also an attempt's lease); doubles after. */
export const EMAIL_RETRY_BASE_MS = 2 * 60_000;
const EMAIL_RETRY_MAX_MS = 60 * 60_000;
/** A send not finished by then counts as failed. Below the first backoff. */
export const EMAIL_SEND_TIMEOUT_MS = 60_000;
/** A notice older than this is not emailed any more: it would arrive stale. */
export const EMAIL_MAX_AGE_MS = 24 * 60 * 60_000;
const SWEEP_BATCH = 20;
const DEFAULT_LOCALE = "en";

type Executor = AuditTx | typeof db;

export type NoticeEmailResult = "sent" | "retry" | "failed";

export interface NoticeEmailOutcome {
  messageId: string;
  result: NoticeEmailResult;
}

/** Lease of attempt number `attempt` and wait before the next one. */
export function noticeEmailBackoffMs(attempt: number): number {
  return Math.min(
    EMAIL_RETRY_BASE_MS * 2 ** Math.max(0, attempt - 1),
    EMAIL_RETRY_MAX_MS,
  );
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
): Promise<NoticeEmailOutcome | null> {
  if (!isEmailConfigured()) return null;
  const claim = await claimNoticeEmail(options);
  if (!claim) return null;
  if (claim.kind === "settled") return claim.outcome;

  const { email } = claim;
  try {
    await sendWithin(
      sendEmail({
        to: email.to,
        template: "appointment-notice",
        locale: email.locale,
        variables: { body: email.body },
      }),
      EMAIL_SEND_TIMEOUT_MS,
    );
  } catch (error) {
    const last = email.attempt >= MAX_EMAIL_ATTEMPTS;
    logger.warn(
      {
        errorName: error instanceof Error ? error.name : "Error",
        messageId: email.messageId,
        attempt: email.attempt,
        final: last,
      },
      "Appointment notice email failed",
    );
    if (!last) return { messageId: email.messageId, result: "retry" };
    await failNotice(db, email.messageId, "send_failed", email.attempt);
    return { messageId: email.messageId, result: "failed" };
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
): Promise<Record<NoticeEmailResult, number>> {
  const counts: Record<NoticeEmailResult, number> = {
    sent: 0,
    retry: 0,
    failed: 0,
  };
  for (let i = 0; i < (options.limit ?? SWEEP_BATCH); i += 1) {
    const outcome = await processNextNoticeEmail({
      workspaceId: options.workspaceId,
    });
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
          isNotNull(message.nextAttemptAt),
          sql`${message.nextAttemptAt} <= ${dbClockUtc()}`,
          options.messageId ? eq(message.id, options.messageId) : undefined,
          options.workspaceId
            ? eq(conversation.workspaceId, options.workspaceId)
            : undefined,
        ),
      )
      .orderBy(message.nextAttemptAt, message.id)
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
      | { appointmentRequestId?: string; channel?: string; language?: string }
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

    // The address is read at send time, never stored on the message.
    const [appt] = await tx
      .select({ contactId: appointmentRequest.contactId })
      .from(appointmentRequest)
      .where(
        and(
          eq(appointmentRequest.id, notice.appointmentRequestId),
          eq(appointmentRequest.workspaceId, row.workspaceId),
        ),
      )
      .limit(1);
    const to = await customerEmail(tx, row.workspaceId, {
      conversationId: row.conversationId,
      contactId: appt?.contactId ?? null,
    });
    if (!to) return settle("no_address");

    const attempt = row.attempts + 1;
    await tx
      .update(message)
      .set({
        deliveryAttempts: attempt,
        nextAttemptAt: sql`${dbClockUtc()} + make_interval(secs => ${noticeEmailBackoffMs(attempt) / 1000})`,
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

/** Rejects after `ms`; the send itself is left to settle (never unhandled). */
function sendWithin<T>(sending: Promise<T>, ms: number): Promise<T> {
  void sending.catch(() => undefined);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("Email send timed out")), ms);
  });
  return Promise.race([sending, timeout]).finally(() => clearTimeout(timer));
}
