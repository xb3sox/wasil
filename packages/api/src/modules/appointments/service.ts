/**
 * Appointment requests (issue #57). The model's `[[APPT]]` directive creates
 * a REQUEST only; staff move it through the transition table below. Every
 * query is scoped by the workspace id from the route.
 */
import { and, desc, eq, sql } from "@workspace/db";
import {
  appointmentRequest,
  contact,
  conversation,
  message,
  notification,
} from "@workspace/db/schema";
import { db } from "@workspace/db/server";
import {
  APPOINTMENT_TRANSITIONS,
  HttpStatusCode,
} from "@workspace/shared/constants";
import { HttpException } from "@workspace/shared/utils";

import { recordAuditEvent } from "../audit/service";
import {
  decodeCreatedCursor,
  encodeCreatedCursor,
  notFound,
} from "../leads/service";

import type { AuditTx } from "../audit/service";
import type { AppointmentDirective } from "../chat/directives";
import type { StaffActor } from "../leads/service";
import type { AppointmentAction } from "@workspace/shared/constants";

type AppointmentRow = typeof appointmentRequest.$inferSelect;
export type AppointmentStatus = AppointmentRow["status"];

/** Staff actions: illegal moves are a 409. The table lives in shared. */
export { APPOINTMENT_TRANSITIONS };
export type { AppointmentAction };

// Conversation timeline entries (staff-only `system` rows; customer
// notification of these actions is a separate issue).
const SYSTEM_MESSAGES: Record<AppointmentAction, string> = {
  confirm: "Appointment request confirmed",
  reschedule: "Appointment request rescheduled",
  reject: "Appointment request rejected",
  cancel: "Appointment request cancelled",
  complete: "Appointment marked completed",
};

/**
 * Stores the request for an assistant message's `[[APPT]]` directive. The
 * unique source message id makes a replay a no-op (null).
 */
export async function createAppointmentFromDirective(
  tx: AuditTx,
  input: {
    workspaceId: string;
    agentId: string;
    conversationId: string;
    contactId: string | null;
    sourceMessageId: string;
    timeZone: string;
    appointment: AppointmentDirective;
  },
): Promise<string | null> {
  const appt = input.appointment;
  const [inserted] = await tx
    .insert(appointmentRequest)
    .values({
      workspaceId: input.workspaceId,
      agentId: input.agentId,
      conversationId: input.conversationId,
      contactId: input.contactId,
      sourceMessageId: input.sourceMessageId,
      service: appt.service,
      requestedAt: appt.requestedAt,
      requestedTimeText: appt.requestedTimeText,
      timezone: input.timeZone,
      notes: appt.notes,
    })
    .onConflictDoNothing({ target: appointmentRequest.sourceMessageId })
    .returning({ id: appointmentRequest.id });
  if (!inserted) return null;

  await tx.insert(notification).values({
    workspaceId: input.workspaceId,
    type: "appointment",
    title: "New appointment request",
    body: appt.service ?? null,
    resourceRef: inserted.id,
  });
  await recordAuditEvent(
    {
      workspaceId: input.workspaceId,
      actorType: "system",
      action: "appointment.requested",
      resourceType: "appointment_request",
      resourceId: inserted.id,
      diff: {
        conversationId: input.conversationId,
        source: "directive",
        messageId: input.sourceMessageId,
        hasTime: appt.requestedAt !== null,
      },
    },
    tx,
  );
  return inserted.id;
}

// ---------------------------------------------------------------------------
// Staff API
// ---------------------------------------------------------------------------

const appointmentSelect = {
  id: appointmentRequest.id,
  agentId: appointmentRequest.agentId,
  conversationId: appointmentRequest.conversationId,
  contactId: appointmentRequest.contactId,
  service: appointmentRequest.service,
  requestedAt: appointmentRequest.requestedAt,
  /**
   * Who read `requestedAt`: every request is created from a chat directive,
   * so a requested time is always the AI's reading of the customer's words,
   * an unverified suggestion staff must check (derived, no column).
   */
  requestedAtSource: sql<
    "ai" | null
  >`case when ${appointmentRequest.requestedAt} is not null then 'ai' end`,
  requestedTimeText: appointmentRequest.requestedTimeText,
  timezone: appointmentRequest.timezone,
  notes: appointmentRequest.notes,
  status: appointmentRequest.status,
  confirmedAt: appointmentRequest.confirmedAt,
  staffUserId: appointmentRequest.staffUserId,
  createdAt: appointmentRequest.createdAt,
  updatedAt: appointmentRequest.updatedAt,
};

/** The appointment's effective time: confirmed, else requested. */
const appointmentTime = sql`coalesce(${appointmentRequest.confirmedAt}, ${appointmentRequest.requestedAt})`;

export interface ListAppointmentsInput {
  workspaceId: string;
  status?: AppointmentStatus;
  agentId?: string;
  /** Range on the effective time (confirmed, else requested). */
  from?: Date;
  to?: Date;
  cursor?: string;
  limit: number;
}

export async function listAppointments(input: ListAppointmentsInput) {
  const cursor = input.cursor ? decodeCreatedCursor(input.cursor) : undefined;
  const rows = await db
    .select({
      ...appointmentSelect,
      cursorAt: sql<string>`${appointmentRequest.createdAt}::text`,
    })
    .from(appointmentRequest)
    .where(
      and(
        eq(appointmentRequest.workspaceId, input.workspaceId),
        input.status ? eq(appointmentRequest.status, input.status) : undefined,
        input.agentId
          ? eq(appointmentRequest.agentId, input.agentId)
          : undefined,
        input.from
          ? sql`${appointmentTime} >= ${input.from.toISOString()}::timestamptz`
          : undefined,
        input.to
          ? sql`${appointmentTime} < ${input.to.toISOString()}::timestamptz`
          : undefined,
        cursor
          ? sql`(${appointmentRequest.createdAt}, ${appointmentRequest.id}) < (${cursor.at}::timestamp, ${cursor.id})`
          : undefined,
      ),
    )
    .orderBy(desc(appointmentRequest.createdAt), desc(appointmentRequest.id))
    .limit(input.limit + 1);

  const page = rows.slice(0, input.limit);
  const last = page.at(-1);
  return {
    appointments: page.map(({ cursorAt: _cursorAt, ...row }) => row),
    nextCursor:
      rows.length > input.limit && last
        ? encodeCreatedCursor({ at: last.cursorAt, id: last.id })
        : null,
  };
}

export async function getAppointment(
  workspaceId: string,
  appointmentId: string,
) {
  const [row] = await db
    .select({
      ...appointmentSelect,
      contact: {
        id: contact.id,
        name: contact.name,
        phone: contact.phone,
        email: contact.email,
      },
      conversation: {
        id: conversation.id,
        channel: conversation.channel,
        status: conversation.status,
      },
    })
    .from(appointmentRequest)
    .leftJoin(
      contact,
      and(
        eq(contact.id, appointmentRequest.contactId),
        eq(contact.workspaceId, workspaceId),
      ),
    )
    .innerJoin(
      conversation,
      and(
        eq(conversation.id, appointmentRequest.conversationId),
        eq(conversation.workspaceId, workspaceId),
      ),
    )
    .where(
      and(
        eq(appointmentRequest.id, appointmentId),
        eq(appointmentRequest.workspaceId, workspaceId),
      ),
    )
    .limit(1);
  if (!row) throw notFound("Appointment request");
  return { ...row, contact: row.contact?.id ? row.contact : null };
}

export async function applyAppointmentAction(
  actor: StaffActor,
  appointmentId: string,
  action: AppointmentAction,
  body: { time?: Date; note?: string },
) {
  await db.transaction(async (tx) => {
    const [row] = await tx
      .select()
      .from(appointmentRequest)
      .where(
        and(
          eq(appointmentRequest.id, appointmentId),
          eq(appointmentRequest.workspaceId, actor.workspaceId),
        ),
      )
      .limit(1)
      .for("update");
    if (!row) throw notFound("Appointment request");

    const rule = APPOINTMENT_TRANSITIONS[action];
    if (!(rule.from as readonly string[]).includes(row.status)) {
      throw new HttpException(HttpStatusCode.CONFLICT, {
        code: "appointment.invalid_transition",
        message: `Cannot ${action} an appointment request that is ${row.status}`,
      });
    }

    let confirmedAt = row.confirmedAt;
    if (action === "reschedule") {
      if (!body.time) throw timeRequired();
      confirmedAt = body.time;
    } else if (action === "confirm") {
      // The AI-read `requestedAt` is never confirmed implicitly: staff send
      // the time they checked (a staff-set time from a reschedule stands).
      confirmedAt = body.time ?? row.confirmedAt;
      if (!confirmedAt) throw timeRequired();
    }

    await tx
      .update(appointmentRequest)
      .set({
        status: rule.to,
        confirmedAt,
        staffUserId: actor.userId,
        ...(body.note ? { notes: body.note } : {}),
      })
      .where(
        and(
          eq(appointmentRequest.id, appointmentId),
          eq(appointmentRequest.workspaceId, actor.workspaceId),
        ),
      );

    const when =
      action === "confirm" || action === "reschedule"
        ? ` for ${confirmedAt!.toISOString()}`
        : "";
    await tx.insert(message).values({
      conversationId: row.conversationId,
      senderType: "system",
      senderRef: actor.userId,
      content: `${SYSTEM_MESSAGES[action]}${when}.`,
      metadata: { appointmentRequestId: row.id, action },
      createdAt: sql`clock_timestamp()`,
    });

    await recordAuditEvent(
      {
        workspaceId: actor.workspaceId,
        actorType: "user",
        actorId: actor.userId,
        action: `appointment.${action}`,
        resourceType: "appointment_request",
        resourceId: row.id,
        ipAddress: actor.ipAddress ?? null,
        userAgent: actor.userAgent ?? null,
        diff: { from: row.status, to: rule.to },
      },
      tx,
    );
  });
  return getAppointment(actor.workspaceId, appointmentId);
}

function timeRequired(): HttpException {
  return new HttpException(HttpStatusCode.UNPROCESSABLE_ENTITY, {
    code: "appointment.time_required",
    message: "A time is required for this action",
  });
}
