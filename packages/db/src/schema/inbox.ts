import { relations } from "drizzle-orm";
import {
  foreignKey,
  index,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
} from "drizzle-orm/pg-core";

import { generateId } from "@workspace/shared/utils";

import {
  createInsertSchema,
  createSelectSchema,
  createUpdateSchema,
} from "../lib/zod";
import { organization } from "./auth";
import { conversation } from "./conversations";

import type * as z from "zod";

export const notificationTypeEnum = pgEnum("notification_type", [
  "escalation",
  "lead",
  "appointment",
  "system",
]);

export const label = pgTable(
  "label",
  {
    id: text().primaryKey().$defaultFn(generateId),
    workspaceId: text()
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    name: text().notNull(),
    // Design-token name: primary | destructive | warning | success | chart-N
    color: text().notNull().default("primary"),
    createdAt: timestamp().notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("label_workspace_name_idx").on(t.workspaceId, t.name),
    // Target of conversation_label's tenant-qualified FK.
    unique("label_id_workspace_unique").on(t.id, t.workspaceId),
  ],
);

export const conversationLabel = pgTable(
  "conversation_label",
  {
    conversationId: text().notNull(),
    labelId: text().notNull(),
    // Denormalized tenant key so every query can filter by workspace first.
    // The composite FKs below force conversation and label into this workspace.
    workspaceId: text()
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    createdAt: timestamp().notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.conversationId, t.labelId] }),
    foreignKey({
      name: "conversation_label_conversation_workspace_fk",
      columns: [t.conversationId, t.workspaceId],
      foreignColumns: [conversation.id, conversation.workspaceId],
    }).onDelete("cascade"),
    foreignKey({
      name: "conversation_label_label_workspace_fk",
      columns: [t.labelId, t.workspaceId],
      foreignColumns: [label.id, label.workspaceId],
    }).onDelete("cascade"),
    index("conversation_label_workspace_label_idx").on(
      t.workspaceId,
      t.labelId,
    ),
    index("conversation_label_label_idx").on(t.labelId),
  ],
);

export const cannedResponse = pgTable(
  "canned_response",
  {
    id: text().primaryKey().$defaultFn(generateId),
    workspaceId: text()
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    title: text().notNull(),
    body: text().notNull(),
    createdAt: timestamp().notNull().defaultNow(),
    updatedAt: timestamp()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (t) => [index("canned_response_workspace_idx").on(t.workspaceId)],
);

export const notification = pgTable(
  "notification",
  {
    id: text().primaryKey().$defaultFn(generateId),
    workspaceId: text()
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    type: notificationTypeEnum().notNull(),
    title: text().notNull(),
    body: text(),
    // Deep-link target, e.g. a conversation id.
    resourceRef: text(),
    readAt: timestamp(),
    createdAt: timestamp().notNull().defaultNow(),
  },
  (t) => [
    index("notification_workspace_read_created_idx").on(
      t.workspaceId,
      t.readAt,
      t.createdAt,
    ),
  ],
);

export const labelRelations = relations(label, ({ many, one }) => ({
  workspace: one(organization, {
    fields: [label.workspaceId],
    references: [organization.id],
  }),
  conversations: many(conversationLabel),
}));

export const conversationLabelRelations = relations(
  conversationLabel,
  ({ one }) => ({
    conversation: one(conversation, {
      fields: [conversationLabel.conversationId],
      references: [conversation.id],
    }),
    label: one(label, {
      fields: [conversationLabel.labelId],
      references: [label.id],
    }),
  }),
);

// Merged by drizzle into conversation's relations; declared here so
// conversations.ts does not import this file (no module cycle).
export const conversationInboxRelations = relations(
  conversation,
  ({ many }) => ({
    labels: many(conversationLabel),
  }),
);

export const insertLabelSchema = createInsertSchema(label);
export const selectLabelSchema = createSelectSchema(label);
export const updateLabelSchema = createUpdateSchema(label);

export const insertConversationLabelSchema =
  createInsertSchema(conversationLabel);
export const selectConversationLabelSchema =
  createSelectSchema(conversationLabel);

export const insertCannedResponseSchema = createInsertSchema(cannedResponse);
export const selectCannedResponseSchema = createSelectSchema(cannedResponse);
export const updateCannedResponseSchema = createUpdateSchema(cannedResponse);

export const insertNotificationSchema = createInsertSchema(notification);
export const selectNotificationSchema = createSelectSchema(notification);

export type SelectLabel = z.infer<typeof selectLabelSchema>;
export type SelectConversationLabel = z.infer<
  typeof selectConversationLabelSchema
>;
export type SelectCannedResponse = z.infer<typeof selectCannedResponseSchema>;
export type SelectNotification = z.infer<typeof selectNotificationSchema>;
