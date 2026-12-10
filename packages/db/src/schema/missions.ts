import { relations, sql } from "drizzle-orm";
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

import { generateId } from "@workspace/shared/utils";

import { organization, user } from "./auth";
import { channelConnection, whatsappTemplate } from "./channels";
import { contactSegment } from "./contacts";
import { contact, conversation, message } from "./conversations";

/**
 * Missions (issue #533): the AI follows up with each contact of a segment
 * over days until a goal is reached (judged by the model on the contact's
 * replies), the contact opts out or declines, or the follow-up limit is hit.
 * First slice: WhatsApp. Opening and re-engagement messages are the
 * mission's approved template (the only kind allowed outside the 24h
 * window); inside the window the model drafts a free-form follow-up. With
 * approval on, drafts wait for staff before they go out. The worker runs it
 * on the existing `SKIP LOCKED` loop (ADR-008); every send is one
 * transaction guarded by the contact's attempt counter.
 */

// `running` = contacts are followed up; `completed` = every contact
// finished; `cancelled` = stopped by staff; `failed` = stopped by the
// system (see `status_reason`).
export const missionStatusEnum = pgEnum("mission_status", [
  "running",
  "completed",
  "cancelled",
  "failed",
]);

// Which messages wait for staff approval: none, only model drafts, or all.
export const missionApprovalEnum = pgEnum("mission_approval", [
  "none",
  "ai_drafts",
  "all",
]);

export const mission = pgTable(
  "mission",
  {
    id: text().primaryKey().$defaultFn(generateId),
    workspaceId: text()
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    name: text().notNull(),
    /** What counts as done, in the owner's words (e.g. "books a visit"). */
    goal: text().notNull(),
    connectionId: text()
      .notNull()
      .references(() => channelConnection.id, { onDelete: "cascade" }),
    // Null once the template is deleted: the mission then stops.
    templateId: text().references(() => whatsappTemplate.id, {
      onDelete: "set null",
    }),
    templateName: text().notNull(),
    templateLanguage: text().notNull(),
    parameters: jsonb().$type<string[]>().notNull().default([]),
    // Resolved when the mission starts; null once the segment is deleted.
    segmentId: text().references(() => contactSegment.id, {
      onDelete: "set null",
    }),
    /** Messages per contact, the first one included. */
    maxAttempts: integer().notNull(),
    /** Quiet time on the thread before the next follow-up. */
    followUpAfterHours: integer().notNull(),
    approval: missionApprovalEnum().notNull().default("none"),
    /** No sends from this local hour until `quietEnd` (equal = none). */
    quietStart: integer().notNull().default(21),
    quietEnd: integer().notNull().default(9),
    timezone: text().notNull().default("Asia/Riyadh"),
    status: missionStatusEnum().notNull().default("running"),
    statusReason: text(),
    startedAt: timestamp(),
    completedAt: timestamp(),
    contactCount: integer().notNull().default(0),
    createdBy: text().references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp().notNull().defaultNow(),
    updatedAt: timestamp()
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    index("mission_workspace_created_idx").on(t.workspaceId, t.createdAt),
    index("mission_status_started_idx").on(t.status, t.startedAt),
    index("mission_connection_idx").on(t.connectionId),
    index("mission_template_idx").on(t.templateId),
    index("mission_segment_idx").on(t.segmentId),
    index("mission_created_by_idx").on(t.createdBy),
    check(
      "mission_limits_check",
      sql`${t.maxAttempts} between 1 and 10 and ${t.followUpAfterHours} between 1 and 720 and ${t.quietStart} between 0 and 23 and ${t.quietEnd} between 0 and 23`,
    ),
  ],
);

// `active` = waiting for `next_action_at` (send, follow up or judge a
// reply); `awaiting_approval` = a draft waits for staff; the rest are final:
// `goal_reached`, `declined` (the contact said no), `opted_out`,
// `limit_reached` (no goal after the last follow-up), `stopped` (staff
// rejected a draft or cancelled the mission), `skipped` (never messaged).
export const missionContactStatusEnum = pgEnum("mission_contact_status", [
  "active",
  "awaiting_approval",
  "goal_reached",
  "declined",
  "opted_out",
  "limit_reached",
  "stopped",
  "skipped",
]);

export const missionDraftKindEnum = pgEnum("mission_draft_kind", [
  "template",
  "text",
]);

export const missionContact = pgTable(
  "mission_contact",
  {
    id: text().primaryKey().$defaultFn(generateId),
    workspaceId: text()
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    missionId: text()
      .notNull()
      .references(() => mission.id, { onDelete: "cascade" }),
    contactId: text().notNull(),
    status: missionContactStatusEnum().notNull().default("active"),
    /** Why it ended (e.g. `contact_opted_out`, `template_unavailable`). */
    statusReason: text(),
    /** Messages sent so far. */
    attempts: integer().notNull().default(0),
    nextActionAt: timestamp().notNull(),
    /** The next message, while it waits for approval (or once approved). */
    draftKind: missionDraftKindEnum(),
    draftText: text(),
    draftApproved: boolean().notNull().default(false),
    lastMessageId: text().references(() => message.id, {
      onDelete: "set null",
    }),
    conversationId: text().references(() => conversation.id, {
      onDelete: "set null",
    }),
    lastSentAt: timestamp(),
    /** The latest customer message the model judged against the goal. */
    evaluatedAt: timestamp(),
    completedAt: timestamp(),
    createdAt: timestamp().notNull().defaultNow(),
    updatedAt: timestamp()
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    // Tenant-qualified: never another workspace's contact; erasing the
    // contact removes its mission rows.
    foreignKey({
      name: "mission_contact_contact_workspace_fk",
      columns: [t.contactId, t.workspaceId],
      foreignColumns: [contact.id, contact.workspaceId],
    }).onDelete("cascade"),
    // One row per contact per mission: starting twice adds nobody twice.
    uniqueIndex("mission_contact_mission_contact_idx").on(
      t.missionId,
      t.contactId,
    ),
    // The worker's scan for due contacts.
    index("mission_contact_status_next_idx").on(t.status, t.nextActionAt),
    index("mission_contact_mission_status_idx").on(t.missionId, t.status),
    index("mission_contact_workspace_contact_idx").on(
      t.workspaceId,
      t.contactId,
    ),
    index("mission_contact_contact_idx").on(t.contactId),
    index("mission_contact_message_idx").on(t.lastMessageId),
    index("mission_contact_conversation_idx").on(t.conversationId),
    check("mission_contact_attempts_check", sql`${t.attempts} >= 0`),
  ],
);

export const missionRelations = relations(mission, ({ one, many }) => ({
  workspace: one(organization, {
    fields: [mission.workspaceId],
    references: [organization.id],
  }),
  connection: one(channelConnection, {
    fields: [mission.connectionId],
    references: [channelConnection.id],
  }),
  contacts: many(missionContact),
}));

export const missionContactRelations = relations(missionContact, ({ one }) => ({
  mission: one(mission, {
    fields: [missionContact.missionId],
    references: [mission.id],
  }),
  contact: one(contact, {
    fields: [missionContact.contactId],
    references: [contact.id],
  }),
}));
