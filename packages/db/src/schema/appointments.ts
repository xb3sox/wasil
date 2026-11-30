import {
  foreignKey,
  index,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

import { generateId } from "@workspace/shared/utils";

import { createSelectSchema } from "../lib/zod";
import { agent } from "./agents";
import { organization, user } from "./auth";
import { contact, conversation, message } from "./conversations";

import type * as z from "zod";

export const appointmentStatusEnum = pgEnum("appointment_status", [
  "requested",
  "confirmed",
  "rescheduled",
  "rejected",
  "cancelled",
  "completed",
]);

/**
 * A visitor's appointment REQUEST captured from the conversation (the agent
 * never books a slot). Staff confirm, reschedule, reject, cancel or
 * complete it.
 */
export const appointmentRequest = pgTable(
  "appointment_request",
  {
    id: text().primaryKey().$defaultFn(generateId),
    workspaceId: text()
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    agentId: text()
      .notNull()
      .references(() => agent.id, { onDelete: "cascade" }),
    // Tenant-qualified: composite FK below.
    conversationId: text().notNull(),
    // Same-workspace is enforced by the hand-written composite FK
    // appointment_request_contact_workspace_fk (ON DELETE SET NULL (contact_id)).
    contactId: text().references(() => contact.id, { onDelete: "set null" }),
    // The assistant message whose directive created this request: makes the
    // directive side effect idempotent per message. Same-conversation is
    // enforced by the hand-written composite FK
    // appointment_request_source_message_conversation_fk (ON DELETE SET NULL
    // (source_message_id)).
    sourceMessageId: text().references(() => message.id, {
      onDelete: "set null",
    }),
    service: text(),
    // Requested time, UTC; null when the model's time could not be parsed.
    requestedAt: timestamp({ withTimezone: true }),
    // The time as the visitor/model wrote it (always kept).
    requestedTimeText: text(),
    timezone: text().notNull().default("Asia/Riyadh"),
    notes: text(),
    status: appointmentStatusEnum().notNull().default("requested"),
    confirmedAt: timestamp({ withTimezone: true }),
    staffUserId: text().references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp().notNull().defaultNow(),
    updatedAt: timestamp()
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    foreignKey({
      name: "appointment_request_conversation_workspace_fk",
      columns: [t.conversationId, t.workspaceId],
      foreignColumns: [conversation.id, conversation.workspaceId],
    }).onDelete("cascade"),
    uniqueIndex("appointment_request_source_message_idx").on(t.sourceMessageId),
    index("appointment_request_workspace_status_created_idx").on(
      t.workspaceId,
      t.status,
      t.createdAt,
    ),
    index("appointment_request_workspace_created_idx").on(
      t.workspaceId,
      t.createdAt,
    ),
    index("appointment_request_workspace_requested_idx").on(
      t.workspaceId,
      t.requestedAt,
    ),
    index("appointment_request_conversation_idx").on(t.conversationId),
    index("appointment_request_contact_idx").on(t.contactId),
    index("appointment_request_staff_user_idx").on(t.staffUserId),
  ],
);

export const selectAppointmentRequestSchema =
  createSelectSchema(appointmentRequest);
export type SelectAppointmentRequest = z.infer<
  typeof selectAppointmentRequestSchema
>;
