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

import { organization, user } from "./auth";

/**
 * Outbound webhooks and the public API (issue #75).
 *
 * A workspace registers HTTPS endpoints; domain events are written to
 * `outbox_event` in the same transaction as the change they describe, one
 * row per subscribed endpoint, and the worker delivers them (signed,
 * retried with exponential backoff, dead-lettered after a maximum number of
 * attempts).
 */
export const webhookEndpoint = pgTable(
  "webhook_endpoint",
  {
    id: text().primaryKey().$defaultFn(generateId),
    workspaceId: text()
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    url: text().notNull(),
    description: text(),
    /** Subscribed event types; the worker only receives these. */
    events: text().array().notNull(),
    /** Signing secret, encrypted with the workspace secrets vault. */
    encryptedSecret: text().notNull(),
    enabled: boolean().notNull().default(true),
    createdBy: text().references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp().notNull().defaultNow(),
    updatedAt: timestamp()
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [index("webhook_endpoint_workspace_idx").on(t.workspaceId)],
);

export const outboxEventStatusEnum = pgEnum("outbox_event_status", [
  "pending",
  "delivered",
  "dead",
]);

/**
 * One delivery of one event to one endpoint. `eventId` and `body` are fixed
 * at enqueue time, so every retry sends the same bytes and the same id (the
 * receiver's idempotency key); only the signature timestamp changes.
 */
export const outboxEvent = pgTable(
  "outbox_event",
  {
    id: text().primaryKey().$defaultFn(generateId),
    workspaceId: text()
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    endpointId: text()
      .notNull()
      .references(() => webhookEndpoint.id, { onDelete: "cascade" }),
    eventId: text().notNull(),
    type: text().notNull(),
    body: text().notNull(),
    status: outboxEventStatusEnum().notNull().default("pending"),
    attempts: integer().notNull().default(0),
    nextAttemptAt: timestamp().notNull().defaultNow(),
    /** Lease: a claimed row is not claimed again before this passes. */
    lockedUntil: timestamp(),
    lastAttemptAt: timestamp(),
    lastStatusCode: integer(),
    lastError: text(),
    deliveredAt: timestamp(),
    createdAt: timestamp().notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("outbox_event_endpoint_event_idx").on(t.endpointId, t.eventId),
    index("outbox_event_status_next_idx").on(t.status, t.nextAttemptAt),
    index("outbox_event_endpoint_created_idx").on(t.endpointId, t.createdAt),
    index("outbox_event_workspace_idx").on(t.workspaceId),
  ],
);

/**
 * Public API keys. Only a SHA-256 hash of the key is stored; the plaintext
 * is shown once at creation. `prefix` is the non-secret start of the key,
 * kept so people can tell keys apart.
 */
export const apiKey = pgTable(
  "api_key",
  {
    id: text().primaryKey().$defaultFn(generateId),
    workspaceId: text()
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    name: text().notNull(),
    prefix: text().notNull(),
    keyHash: text().notNull(),
    /** Empty means unrestricted (keys from before scopes existed). */
    scopes: text().array().notNull().default([]),
    createdBy: text().references(() => user.id, { onDelete: "set null" }),
    lastUsedAt: timestamp(),
    revokedAt: timestamp(),
    createdAt: timestamp().notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("api_key_hash_idx").on(t.keyHash),
    index("api_key_workspace_idx").on(t.workspaceId),
  ],
);

/**
 * Which workspace a Shopify shop is connected to (#577). The token and the
 * shop domain stay in the encrypted vault (`integration:shopify:*`); this row
 * is the plaintext owner that webhooks are routed by. The unique indexes
 * keep one workspace per shop (the newest authorization takes over) and one
 * shop per workspace. Created and deleted with the vault rows.
 */
export const shopifyConnection = pgTable(
  "shopify_connection",
  {
    id: text().primaryKey().$defaultFn(generateId),
    workspaceId: text()
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    /** Normalized `<store>.myshopify.com`. */
    shop: text().notNull(),
    /**
     * When the owner authorized the app, taken before the OAuth code
     * exchange. A shop webhook triggered at or before it is about an
     * earlier install (e.g. the uninstall a disconnect queued).
     */
    authorizedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    uniqueIndex("shopify_connection_shop_idx").on(t.shop),
    uniqueIndex("shopify_connection_workspace_idx").on(t.workspaceId),
  ],
);

export type SelectWebhookEndpoint = typeof webhookEndpoint.$inferSelect;
export type SelectOutboxEvent = typeof outboxEvent.$inferSelect;
export type SelectApiKey = typeof apiKey.$inferSelect;
