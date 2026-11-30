import { relations } from "drizzle-orm";
import {
  boolean,
  foreignKey,
  index,
  integer,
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

export const channelTypeEnum = pgEnum("channel_type", ["whatsapp"]);

// `pending` = created, not yet verified by the provider; `connected` = live;
// `disabled` = refuses all inbound traffic (the row keeps its phone number).
export const channelConnectionStatusEnum = pgEnum("channel_connection_status", [
  "pending",
  "connected",
  "disabled",
]);

/**
 * A workspace's connection to an external messaging channel (WhatsApp Cloud
 * API). Provider credentials are AES-GCM envelopes from the secrets vault
 * (`encryptWorkspaceSecret`, AAD bound to workspace + connection) — never
 * plaintext. The verify token is stored only as its SHA-256.
 */
export const channelConnection = pgTable(
  "channel_connection",
  {
    id: text().primaryKey().$defaultFn(generateId),
    workspaceId: text()
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    type: channelTypeEnum().notNull().default("whatsapp"),
    status: channelConnectionStatusEnum().notNull().default("pending"),
    // Agent that answers inbound messages on this connection.
    agentId: text()
      .notNull()
      .references(() => agent.id, { onDelete: "cascade" }),
    // Meta phone number id: the tenant routing key of every inbound payload.
    phoneNumberId: text().notNull(),
    wabaId: text(),
    displayPhoneNumber: text(),
    verifyTokenHash: text(),
    accessTokenEncrypted: text(),
    appSecretEncrypted: text(),
    // Test number / simulator use: never a production customer line.
    sandbox: boolean().notNull().default(false),
    createdBy: text().references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp().notNull().defaultNow(),
    updatedAt: timestamp()
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    // One phone number maps to exactly one workspace, platform-wide.
    uniqueIndex("channel_connection_phone_number_id_idx").on(t.phoneNumberId),
    index("channel_connection_workspace_idx").on(t.workspaceId),
    // Each verify token identifies exactly one connection in the handshake.
    uniqueIndex("channel_connection_verify_token_hash_idx").on(
      t.verifyTokenHash,
    ),
  ],
);

export const channelConnectionRelations = relations(
  channelConnection,
  ({ one }) => ({
    workspace: one(organization, {
      fields: [channelConnection.workspaceId],
      references: [organization.id],
    }),
    agent: one(agent, {
      fields: [channelConnection.agentId],
      references: [agent.id],
    }),
    creator: one(user, {
      fields: [channelConnection.createdBy],
      references: [user.id],
    }),
  }),
);

// `queued` = waiting for a worker (or its backoff); `sending` = claimed and
// handed to the provider (the idempotency marker: never re-sent
// automatically); `done` = settled; `failed` = permanent failure.
export const whatsappSendJobStatusEnum = pgEnum("whatsapp_send_job_status", [
  "queued",
  "sending",
  "done",
  "failed",
]);

/**
 * Durable outbox for WhatsApp sends (issue #66): one row per outbound
 * message, written in the same transaction as the `pending` message and
 * drained by the worker.
 */
export const whatsappSendJob = pgTable(
  "whatsapp_send_job",
  {
    id: text().primaryKey().$defaultFn(generateId),
    workspaceId: text()
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    // Tenant-qualified: the message's conversation, checked by the
    // composite FKs below (the message link stays inside the workspace).
    conversationId: text().notNull(),
    messageId: text().notNull(),
    status: whatsappSendJobStatusEnum().notNull().default("queued"),
    // Sent to Meta as `biz_opaque_callback_data`; renewed on every re-queue,
    // so a late status of an earlier attempt never settles a retry.
    callbackId: text().notNull().$defaultFn(generateId),
    attempts: integer().notNull().default(0),
    nextAttemptAt: timestamp().notNull().defaultNow(),
    lastError: text(),
    startedAt: timestamp(),
    completedAt: timestamp(),
    createdAt: timestamp().notNull().defaultNow(),
    updatedAt: timestamp()
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    foreignKey({
      name: "whatsapp_send_job_conversation_workspace_fk",
      columns: [t.conversationId, t.workspaceId],
      foreignColumns: [conversation.id, conversation.workspaceId],
    }).onDelete("cascade"),
    foreignKey({
      name: "whatsapp_send_job_message_conversation_fk",
      columns: [t.messageId, t.conversationId],
      foreignColumns: [message.id, message.conversationId],
    }).onDelete("cascade"),
    index("whatsapp_send_job_conversation_idx").on(t.conversationId),
    uniqueIndex("whatsapp_send_job_message_idx").on(t.messageId),
    uniqueIndex("whatsapp_send_job_callback_idx").on(t.callbackId),
    index("whatsapp_send_job_status_next_idx").on(t.status, t.nextAttemptAt),
    index("whatsapp_send_job_workspace_idx").on(t.workspaceId),
  ],
);

export const whatsappTemplateCategoryEnum = pgEnum(
  "whatsapp_template_category",
  ["marketing", "utility", "authentication"],
);

// Mirrors Meta's review state; only `approved` templates can be sent.
export const whatsappTemplateStatusEnum = pgEnum("whatsapp_template_status", [
  "approved",
  "pending",
  "rejected",
  "paused",
  "disabled",
]);

/**
 * A message template the workspace has had approved in Meta for one
 * connection (issue #66, slice 2). Entered by hand for now; the body keeps
 * Meta's positional variables (`{{1}}`, `{{2}}`, ...).
 */
export const whatsappTemplate = pgTable(
  "whatsapp_template",
  {
    id: text().primaryKey().$defaultFn(generateId),
    workspaceId: text()
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    connectionId: text()
      .notNull()
      .references(() => channelConnection.id, { onDelete: "cascade" }),
    name: text().notNull(),
    languageCode: text().notNull(),
    category: whatsappTemplateCategoryEnum().notNull(),
    bodyText: text().notNull(),
    variableCount: integer().notNull().default(0),
    status: whatsappTemplateStatusEnum().notNull().default("approved"),
    createdBy: text().references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp().notNull().defaultNow(),
    updatedAt: timestamp()
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    // Meta identifies a template by name + language within its account.
    uniqueIndex("whatsapp_template_connection_name_lang_idx").on(
      t.connectionId,
      t.name,
      t.languageCode,
    ),
    index("whatsapp_template_workspace_idx").on(t.workspaceId),
  ],
);

/**
 * A contact's consent to business-initiated (template) messages on one
 * connection, from their latest opt-out / opt-in keyword. `eventAt` is
 * Meta's timestamp of that message: an older keyword delivered late never
 * overrides a newer one. Both transitions are audited.
 */
export const whatsappOptOut = pgTable(
  "whatsapp_opt_out",
  {
    id: text().primaryKey().$defaultFn(generateId),
    workspaceId: text()
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    connectionId: text()
      .notNull()
      .references(() => channelConnection.id, { onDelete: "cascade" }),
    // Tenant-qualified: composite FK below.
    contactId: text().notNull(),
    optedOut: boolean().notNull().default(true),
    eventAt: timestamp().notNull(),
    keyword: text(),
    sourceMessageId: text(),
    createdAt: timestamp().notNull().defaultNow(),
    updatedAt: timestamp()
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    foreignKey({
      name: "whatsapp_opt_out_contact_workspace_fk",
      columns: [t.contactId, t.workspaceId],
      foreignColumns: [contact.id, contact.workspaceId],
    }).onDelete("cascade"),
    uniqueIndex("whatsapp_opt_out_connection_contact_idx").on(
      t.connectionId,
      t.contactId,
    ),
    index("whatsapp_opt_out_workspace_idx").on(t.workspaceId),
  ],
);

export const selectChannelConnectionSchema =
  createSelectSchema(channelConnection);

export type SelectChannelConnection = z.infer<
  typeof selectChannelConnectionSchema
>;
