import { relations } from "drizzle-orm";
import {
  boolean,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  real,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

import { generateId } from "@workspace/shared/utils";

import {
  createInsertSchema,
  createSelectSchema,
  createUpdateSchema,
} from "../lib/zod";
import { agent } from "./agents";
import { organization } from "./auth";
import { dataSource, documentChunk } from "./knowledge";

import type * as z from "zod";

export const conversationStatusEnum = pgEnum("conversation_status", [
  "active",
  "escalated",
  "closed",
]);

export const conversationChannelEnum = pgEnum("conversation_channel", [
  "playground",
  "widget",
  "hosted",
  "api",
]);

export const messageSenderTypeEnum = pgEnum("message_sender_type", [
  "visitor",
  "agent",
  "human",
]);

export const feedbackRatingEnum = pgEnum("feedback_rating", ["up", "down"]);

export const unresolvedInquiryStatusEnum = pgEnum("unresolved_inquiry_status", [
  "open",
  "resolved",
  "dismissed",
]);

export const messageAttachment = pgTable(
  "message_attachment",
  {
    id: text().primaryKey().$defaultFn(generateId),
    workspaceId: text()
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    agentId: text()
      .notNull()
      .references(() => agent.id, { onDelete: "cascade" }),
    conversationId: text()
      .notNull()
      .references(() => conversation.id, { onDelete: "cascade" }),
    messageId: text().references(() => message.id, { onDelete: "set null" }),
    filename: text().notNull(),
    mimeType: text().notNull(),
    sizeBytes: integer().notNull(),
    sha256: text().notNull(),
    storagePath: text().notNull(),
    visionSummary: text(),
    forwardedToChatwootAt: timestamp(),
    createdAt: timestamp().notNull().defaultNow(),
  },
  (t) => [
    index("message_attachment_workspace_conv_idx").on(
      t.workspaceId,
      t.conversationId,
    ),
    index("message_attachment_message_idx").on(t.messageId),
  ],
);

export const conversation = pgTable(
  "conversation",
  {
    id: text().primaryKey().$defaultFn(generateId),
    workspaceId: text()
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    agentId: text()
      .notNull()
      .references(() => agent.id, { onDelete: "cascade" }),
    visitorId: text().notNull(),
    status: conversationStatusEnum().notNull().default("active"),
    channel: conversationChannelEnum().notNull().default("playground"),
    leadCaptured: boolean().notNull().default(false),
    escalatedTo: text(),
    createdAt: timestamp().notNull().defaultNow(),
    updatedAt: timestamp()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    index("conversation_workspace_agent_idx").on(t.workspaceId, t.agentId),
    index("conversation_visitor_idx").on(t.visitorId),
  ],
);

export const message = pgTable(
  "message",
  {
    id: text().primaryKey().$defaultFn(generateId),
    conversationId: text()
      .notNull()
      .references(() => conversation.id, { onDelete: "cascade" }),
    senderType: messageSenderTypeEnum().notNull(),
    content: text().notNull(),
    isRefusal: boolean().notNull().default(false),
    promptTokens: integer().notNull().default(0),
    completionTokens: integer().notNull().default(0),
    latencyMs: integer(),
    createdAt: timestamp().notNull().defaultNow(),
  },
  (t) => [
    index("message_conversation_idx").on(t.conversationId),
    index("message_created_at_idx").on(t.createdAt),
  ],
);

export const messageSource = pgTable(
  "message_source",
  {
    id: text().primaryKey().$defaultFn(generateId),
    messageId: text()
      .notNull()
      .references(() => message.id, { onDelete: "cascade" }),
    chunkId: text().references(() => documentChunk.id, {
      onDelete: "set null",
    }),
    quotedContent: text().notNull(),
    similarityScore: real().notNull(),
    citationIndex: integer().notNull(),
  },
  (t) => [
    index("message_source_message_idx").on(t.messageId),
    index("message_source_chunk_idx").on(t.chunkId),
  ],
);

export const chatwootMapping = pgTable(
  "chatwoot_mapping",
  {
    id: text().primaryKey().$defaultFn(generateId),
    workspaceId: text()
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    conversationId: text()
      .notNull()
      .references(() => conversation.id, { onDelete: "cascade" }),
    chatwootAccountId: text().notNull(),
    chatwootInboxId: text().notNull(),
    chatwootConversationId: text().notNull(),
    createdAt: timestamp().notNull().defaultNow(),
  },
  (t) => [
    index("chatwoot_mapping_workspace_idx").on(t.workspaceId),
    uniqueIndex("chatwoot_mapping_conversation_idx").on(t.conversationId),
  ],
);

export const webhookDelivery = pgTable(
  "webhook_delivery",
  {
    id: text().primaryKey().$defaultFn(generateId),
    workspaceId: text()
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    provider: text().notNull(),
    deliveryId: text().notNull(),
    status: text().notNull().default("processed"),
    payloadHash: text().notNull(),
    receivedAt: timestamp().notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("webhook_delivery_provider_id_idx").on(
      t.workspaceId,
      t.provider,
      t.deliveryId,
    ),
    index("webhook_delivery_workspace_idx").on(t.workspaceId),
  ],
);

export const lead = pgTable(
  "lead",
  {
    id: text().primaryKey().$defaultFn(generateId),
    workspaceId: text()
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    agentId: text()
      .notNull()
      .references(() => agent.id, { onDelete: "cascade" }),
    conversationId: text().references(() => conversation.id, {
      onDelete: "set null",
    }),
    visitorId: text().notNull(),
    name: text(),
    email: text().notNull(),
    phone: text(),
    company: text(),
    metadata: jsonb().$type<Record<string, unknown>>(),
    createdAt: timestamp().notNull().defaultNow(),
  },
  (t) => [
    index("lead_workspace_agent_idx").on(t.workspaceId, t.agentId),
    index("lead_conversation_idx").on(t.conversationId),
  ],
);

export const messageFeedback = pgTable(
  "message_feedback",
  {
    id: text().primaryKey().$defaultFn(generateId),
    workspaceId: text()
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    agentId: text()
      .notNull()
      .references(() => agent.id, { onDelete: "cascade" }),
    conversationId: text()
      .notNull()
      .references(() => conversation.id, { onDelete: "cascade" }),
    messageId: text()
      .notNull()
      .references(() => message.id, { onDelete: "cascade" }),
    rating: feedbackRatingEnum().notNull(),
    comment: text(),
    createdAt: timestamp().notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("message_feedback_message_idx").on(t.messageId),
    index("message_feedback_workspace_agent_idx").on(t.workspaceId, t.agentId),
  ],
);

export const unresolvedInquiry = pgTable(
  "unresolved_inquiry",
  {
    id: text().primaryKey().$defaultFn(generateId),
    workspaceId: text()
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    agentId: text()
      .notNull()
      .references(() => agent.id, { onDelete: "cascade" }),
    normalizedQuestion: text().notNull(),
    sampleQuestion: text().notNull(),
    occurrenceCount: integer().notNull().default(1),
    lastConversationId: text().references(() => conversation.id, {
      onDelete: "set null",
    }),
    status: unresolvedInquiryStatusEnum().notNull().default("open"),
    resolvedSourceId: text().references(() => dataSource.id, {
      onDelete: "set null",
    }),
    lastSeenAt: timestamp().notNull().defaultNow(),
    createdAt: timestamp().notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("unresolved_inquiry_agent_question_idx").on(
      t.agentId,
      t.normalizedQuestion,
    ),
    index("unresolved_inquiry_workspace_agent_idx").on(
      t.workspaceId,
      t.agentId,
      t.status,
    ),
  ],
);

export const conversationRelations = relations(
  conversation,
  ({ many, one }) => ({
    workspace: one(organization, {
      fields: [conversation.workspaceId],
      references: [organization.id],
    }),
    agent: one(agent, {
      fields: [conversation.agentId],
      references: [agent.id],
    }),
    messages: many(message),
    attachments: many(messageAttachment),
  }),
);

export const messageRelations = relations(message, ({ many, one }) => ({
  conversation: one(conversation, {
    fields: [message.conversationId],
    references: [conversation.id],
  }),
  sources: many(messageSource),
  attachments: many(messageAttachment),
}));

export const messageAttachmentRelations = relations(
  messageAttachment,
  ({ one }) => ({
    workspace: one(organization, {
      fields: [messageAttachment.workspaceId],
      references: [organization.id],
    }),
    agent: one(agent, {
      fields: [messageAttachment.agentId],
      references: [agent.id],
    }),
    conversation: one(conversation, {
      fields: [messageAttachment.conversationId],
      references: [conversation.id],
    }),
    message: one(message, {
      fields: [messageAttachment.messageId],
      references: [message.id],
    }),
  }),
);

export const messageSourceRelations = relations(messageSource, ({ one }) => ({
  message: one(message, {
    fields: [messageSource.messageId],
    references: [message.id],
  }),
  chunk: one(documentChunk, {
    fields: [messageSource.chunkId],
    references: [documentChunk.id],
  }),
}));

export const insertConversationSchema = createInsertSchema(conversation);
export const selectConversationSchema = createSelectSchema(conversation);
export const updateConversationSchema = createUpdateSchema(conversation);

export const insertMessageSchema = createInsertSchema(message);
export const selectMessageSchema = createSelectSchema(message);

export const insertMessageSourceSchema = createInsertSchema(messageSource);
export const selectMessageSourceSchema = createSelectSchema(messageSource);

export const insertLeadSchema = createInsertSchema(lead);
export const selectLeadSchema = createSelectSchema(lead);

export const insertMessageFeedbackSchema = createInsertSchema(messageFeedback);
export const selectMessageFeedbackSchema = createSelectSchema(messageFeedback);

export const insertUnresolvedInquirySchema =
  createInsertSchema(unresolvedInquiry);
export const selectUnresolvedInquirySchema =
  createSelectSchema(unresolvedInquiry);

export const insertMessageAttachmentSchema =
  createInsertSchema(messageAttachment);
export const selectMessageAttachmentSchema =
  createSelectSchema(messageAttachment);

export type SelectConversation = z.infer<typeof selectConversationSchema>;
export type SelectMessage = z.infer<typeof selectMessageSchema>;
export type SelectMessageSource = z.infer<typeof selectMessageSourceSchema>;
export type SelectLead = z.infer<typeof selectLeadSchema>;
export type SelectMessageFeedback = z.infer<typeof selectMessageFeedbackSchema>;
export type SelectUnresolvedInquiry = z.infer<
  typeof selectUnresolvedInquirySchema
>;
export type SelectMessageAttachment = z.infer<
  typeof selectMessageAttachmentSchema
>;
