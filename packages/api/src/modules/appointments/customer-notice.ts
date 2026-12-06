/**
 * Customer notices for staff actions on appointment requests (issue #145).
 *
 * One entry point, `notifyCustomerOfAppointment`, runs inside the staff
 * action's transaction. It stores a customer-visible `human` message (the
 * sender type the widget, hosted chat and WhatsApp outbox already treat as a
 * staff reply) and delivers it on the conversation's channel:
 *
 * - widget / hosted / playground: the stored message is the delivery (the
 *   visitor's next messages read returns it);
 * - WhatsApp: queued through the outbox. Outside the 24-hour window the
 *   outbox stores it `failed` (`outside_service_window`) and the staff action
 *   still succeeds: staff are told the customer was not reached;
 * - any other channel: an email, only when an address is known for the
 *   contact or lead AND email is configured. The stored message is the
 *   outbox entry (`notice-email.ts`): sent right after the commit (no SMTP
 *   inside the row lock) and, after a crash or a failed send, by the worker
 *   with retry. Otherwise nothing is stored ("no channel").
 *
 * Idempotent: the latest notice for the appointment carries a key of
 * (appointment id, resulting status, appointment time). The same key again
 * (a repeated reschedule, a client retry) stores nothing and reports the
 * stored notice's current delivery state; an email still `pending` gets an
 * immediate attempt if one is due (the outbox claim prevents a double send).
 */
import { and, desc, eq, sql } from "@workspace/db";
import {
  agent,
  conversation,
  dbClockUtc,
  message,
  organization,
} from "@workspace/db/schema";
import { db } from "@workspace/db/server";
import { isEmailConfigured } from "@workspace/email/server";
import { getTranslation } from "@workspace/i18n/server";
import { logger } from "@workspace/shared/logger";
import { resolveTimeZone } from "@workspace/shared/utils";

import { sendWhatsAppMessage } from "../whatsapp/outbox";
import {
  appointmentNoticeKey,
  customerEmail,
  processNextNoticeEmail,
} from "./notice-email";

export { appointmentNoticeKey };

import type { AuditTx } from "../audit/service";
import type {
  AppointmentAction,
  AppointmentNoticeChannel,
  AppointmentNoticeOutcome,
} from "@workspace/shared/constants";

export type NoticeAction = Exclude<AppointmentAction, "complete">;

/** Channels whose visitor reads stored messages directly. */
const STORED_READ_CHANNELS = new Set(["widget", "hosted", "playground"]);

const SERVICE_MAX_LENGTH = 80;

/**
 * The appointment's zone when it is a valid IANA id, else the workspace zone
 * (issue #213), else the platform default. The workspace zone is a required
 * argument so a new notice path cannot silently skip it; pass `null` only
 * when no workspace zone is known.
 */
export function resolveNoticeTimeZone(
  zone: string | null | undefined,
  workspaceTimeZone: string | null | undefined,
): string {
  return resolveTimeZone(zone, workspaceTimeZone);
}

/**
 * The appointment time as the customer reads it: weekday, day, month name,
 * year and time in the zone, with the zone's localized name. Gregorian
 * calendar and Latin digits in every language, like the rest of the app.
 */
export function formatNoticeTime(
  at: Date,
  language: string,
  timeZone: string,
): { time: string; zone: string } {
  const locale = `${language}-u-nu-latn-ca-gregory`;
  const time = new Intl.DateTimeFormat(locale, {
    timeZone,
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(at);
  const zone =
    new Intl.DateTimeFormat(locale, { timeZone, timeZoneName: "long" })
      .formatToParts(at)
      .find((part) => part.type === "timeZoneName")?.value ?? timeZone;
  return { time, zone };
}

/** The translated notice text and the language it was resolved in. */
export async function appointmentNoticeText(input: {
  action: NoticeAction;
  /** Agent language, else request locale; undefined → platform default. */
  locale: string | undefined;
  at: Date | null;
  timeZone: string;
  service: string | null;
}): Promise<{ text: string; language: string }> {
  const { t, i18n } = await getTranslation({
    locale: input.locale,
    ns: "common",
  });
  const language = i18n.language;
  const service = input.service?.trim().slice(0, SERVICE_MAX_LENGTH) || null;
  if (input.action === "reject") {
    return { text: t("appointmentNotice.rejected"), language };
  }
  if (input.action === "cancel") {
    return { text: t("appointmentNotice.cancelled"), language };
  }
  // confirm / reschedule always carry a time (the action requires one).
  const { time, zone } = formatNoticeTime(
    input.at ?? new Date(),
    language,
    input.timeZone,
  );
  const base =
    input.action === "confirm"
      ? "appointmentNotice.confirmed"
      : "appointmentNotice.rescheduled";
  return {
    text: service
      ? t(`${base}Service`, { time, zone, service })
      : t(base, { time, zone }),
    language,
  };
}

interface StoredNotice {
  appointmentRequestId: string;
  key: string;
  status: string;
  channel: AppointmentNoticeChannel;
  /** The language the text was resolved in (email locale on a retry). */
  language?: string;
  outcome: Pick<AppointmentNoticeOutcome, "deliveredTo" | "notReached">;
}

export interface CustomerNoticeResult {
  outcome: AppointmentNoticeOutcome;
  /** Email only: sends after the commit and reports the final outcome. */
  afterCommit?: () => Promise<AppointmentNoticeOutcome>;
}

const outcomeOf = (
  deliveredTo: AppointmentNoticeChannel | null,
  notReached: AppointmentNoticeOutcome["notReached"],
): AppointmentNoticeOutcome => ({
  deliveredTo,
  notReached,
  repeated: false,
  pending: false,
});

/**
 * A repeated notice reports the stored message's CURRENT delivery state (the
 * outbox or the email send may have failed or still be in flight since).
 */
function currentOutcome(
  notice: StoredNotice,
  row: {
    deliveryStatus: string;
    metadata: Record<string, unknown> | null;
  },
): AppointmentNoticeOutcome {
  if (row.deliveryStatus === "failed") {
    const code = (row.metadata?.deliveryError as { code?: unknown } | undefined)
      ?.code;
    return {
      ...outcomeOf(
        null,
        notice.channel === "whatsapp" && code === "outside_service_window"
          ? "outside_window"
          : "send_failed",
      ),
      repeated: true,
    };
  }
  return {
    ...outcomeOf(notice.channel, null),
    repeated: true,
    pending: row.deliveryStatus === "pending",
  };
}

export async function notifyCustomerOfAppointment(
  tx: AuditTx,
  input: {
    workspaceId: string;
    staffUserId: string;
    appointment: {
      id: string;
      agentId: string;
      conversationId: string;
      contactId: string | null;
      service: string | null;
      timezone: string;
    };
    action: NoticeAction;
    /** The status the action moved the appointment to. */
    status: string;
    /** The confirmed time after the action (null for reject without one). */
    at: Date | null;
    /** The staff request's locale (second in the language rule). */
    requestLocale?: string;
  },
): Promise<CustomerNoticeResult> {
  const appt = input.appointment;
  const key = appointmentNoticeKey(appt.id, input.status, input.at);

  // Only the latest notice counts: confirm(T) → reschedule(T2) → confirm(T)
  // is a real change the customer must hear about.
  const [latest] = await tx
    .select({
      id: message.id,
      content: message.content,
      deliveryStatus: message.deliveryStatus,
      metadata: message.metadata,
    })
    .from(message)
    .where(
      and(
        eq(message.conversationId, appt.conversationId),
        sql`${message.metadata} -> 'appointmentNotice' ->> 'appointmentRequestId' = ${appt.id}`,
      ),
    )
    .orderBy(desc(message.createdAt), desc(message.id))
    .limit(1);
  const previous = latest?.metadata?.appointmentNotice as
    | StoredNotice
    | undefined;
  if (latest && previous?.key === key) {
    // An email still `pending` (a crash after the commit, a send in flight
    // or backing off): try now if it is due; the outbox claim keeps an
    // in-flight send from going out twice, and the worker retries otherwise.
    if (previous.channel === "email" && latest.deliveryStatus === "pending") {
      return {
        outcome: currentOutcome(previous, latest),
        afterCommit: async () => ({
          ...(await sendNoticeEmailNow(latest.id)),
          repeated: true,
        }),
      };
    }
    return { outcome: currentOutcome(previous, latest) };
  }

  const [conv] = await tx
    .select({
      channel: conversation.channel,
      language: sql<string | null>`${agent.branding} ->> 'language'`.as(
        "agent_language",
      ),
      workspaceTimeZone: organization.timeZone,
    })
    .from(conversation)
    .innerJoin(organization, eq(organization.id, conversation.workspaceId))
    .innerJoin(
      agent,
      and(
        eq(agent.id, conversation.agentId),
        eq(agent.workspaceId, input.workspaceId),
      ),
    )
    .where(
      and(
        eq(conversation.id, appt.conversationId),
        eq(conversation.workspaceId, input.workspaceId),
      ),
    )
    .limit(1);
  if (!conv) return { outcome: outcomeOf(null, "no_channel") };

  const channel: AppointmentNoticeChannel | null = STORED_READ_CHANNELS.has(
    conv.channel,
  )
    ? "widget"
    : conv.channel === "whatsapp"
      ? "whatsapp"
      : null;
  const email =
    channel === null && isEmailConfigured()
      ? await customerEmail(tx, input.workspaceId, appt)
      : null;
  if (channel === null && !email) {
    return { outcome: outcomeOf(null, "no_channel") };
  }

  const { text, language } = await appointmentNoticeText({
    action: input.action,
    locale: agentLanguage(conv.language) ?? input.requestLocale,
    at: input.at,
    timeZone: resolveNoticeTimeZone(appt.timezone, conv.workspaceTimeZone),
    service: appt.service,
  });

  const delivery = channel ?? "email";
  const notice: StoredNotice = {
    appointmentRequestId: appt.id,
    key,
    status: input.status,
    channel: delivery,
    language,
    outcome: { deliveredTo: delivery, notReached: null },
  };
  const [saved] = await tx
    .insert(message)
    .values({
      conversationId: appt.conversationId,
      senderType: "human",
      senderRef: input.staffUserId,
      content: text,
      deliveryStatus: delivery === "widget" ? "sent" : "pending",
      // An email notice is an outbox entry, due at once.
      ...(delivery === "email" ? { nextAttemptAt: dbClockUtc() } : {}),
      metadata: { appointmentNotice: notice },
      createdAt: sql`clock_timestamp()`,
    })
    .returning({ id: message.id });
  if (!saved) throw new Error("Failed to store the appointment notice");

  await tx
    .update(conversation)
    .set({ lastMessageAt: sql`clock_timestamp()` })
    .where(
      and(
        eq(conversation.id, appt.conversationId),
        eq(conversation.workspaceId, input.workspaceId),
      ),
    );

  if (delivery === "whatsapp") {
    const queued = await sendWhatsAppMessage(tx, {
      workspaceId: input.workspaceId,
      messageId: saved.id,
    });
    if (queued.queued) return { outcome: outcomeOf("whatsapp", null) };
    // The outbox stored the message `failed` with the reason; keep the
    // outcome on the notice so a repeat reports the same thing.
    const outcome = outcomeOf(null, "outside_window");
    await setNoticeOutcome(tx, saved.id, outcome);
    return { outcome };
  }

  if (delivery === "email" && email) {
    return {
      outcome: outcomeOf("email", null),
      afterCommit: () => sendNoticeEmailNow(saved.id),
    };
  }

  return { outcome: outcomeOf("widget", null) };
}

function agentLanguage(value: string | null): string | undefined {
  return value === "ar" || value === "en" ? value : undefined;
}

async function setNoticeOutcome(
  tx: AuditTx,
  messageId: string,
  outcome: AppointmentNoticeOutcome,
) {
  const stored = {
    deliveredTo: outcome.deliveredTo,
    notReached: outcome.notReached,
  };
  await tx
    .update(message)
    .set({
      metadata: sql`jsonb_set(${message.metadata}, '{appointmentNotice,outcome}', ${JSON.stringify(stored)}::jsonb)`,
    })
    .where(eq(message.id, messageId));
}

/**
 * The immediate attempt right after the commit, through the same outbox
 * claim as the worker. Never throws: the action already committed, and a
 * notice not sent now stays queued for the worker.
 */
async function sendNoticeEmailNow(
  messageId: string,
): Promise<AppointmentNoticeOutcome> {
  try {
    const done = await processNextNoticeEmail({ messageId });
    if (done?.result === "sent") return outcomeOf("email", null);
    if (done?.result === "failed") return outcomeOf(null, "send_failed");
    if (!done) {
      // Not claimable now: sent or failed meanwhile, in flight, or backing off.
      const [current] = await db
        .select({ deliveryStatus: message.deliveryStatus })
        .from(message)
        .where(eq(message.id, messageId))
        .limit(1);
      if (current?.deliveryStatus === "failed") {
        return outcomeOf(null, "send_failed");
      }
      if (current?.deliveryStatus === "sent") return outcomeOf("email", null);
    }
  } catch (error) {
    logger.warn(
      { errorName: error instanceof Error ? error.name : "Error", messageId },
      "Appointment notice email left to the worker",
    );
  }
  return { ...outcomeOf("email", null), pending: true };
}
