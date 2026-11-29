import { relations } from "drizzle-orm";
import {
  boolean,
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
import { message } from "./conversations";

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
    messageId: text()
      .notNull()
      .references(() => message.id, { onDelete: "cascade" }),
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
    uniqueIndex("whatsapp_send_job_message_idx").on(t.messageId),
    uniqueIndex("whatsapp_send_job_callback_idx").on(t.callbackId),
    index("whatsapp_send_job_status_next_idx").on(t.status, t.nextAttemptAt),
    index("whatsapp_send_job_workspace_idx").on(t.workspaceId),
  ],
);

export const selectChannelConnectionSchema =
  createSelectSchema(channelConnection);

export type SelectChannelConnection = z.infer<
  typeof selectChannelConnectionSchema
>;
