import { relations, sql } from "drizzle-orm";
import {
  bigint,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

import { generateId } from "@workspace/shared/utils";

import { createInsertSchema, createSelectSchema } from "../lib/zod";
import { agent } from "./agents";
import { organization, user } from "./auth";

import type * as z from "zod";

export const actorTypeEnum = pgEnum("actor_type", [
  "user",
  "system",
  "webhook",
]);

/**
 * Append-only, HMAC-chained audit log (#48). A trigger (migration `audit_append_only`)
 * rejects UPDATE and DELETE; the only delete path is the retention purge in
 * `packages/api/src/modules/audit/service.ts`, which exports first. There is
 * deliberately no foreign key on `workspace_id` or `actor_id`: rows (and the
 * ids they hash over) outlive the workspace and the user.
 */
export const auditEvent = pgTable(
  "audit_event",
  {
    id: text().primaryKey().$defaultFn(generateId),
    workspaceId: text().notNull(),
    sequenceNumber: integer().notNull().default(0),
    prevHash: text()
      .notNull()
      .default(
        "0000000000000000000000000000000000000000000000000000000000000000",
      ),
    entryHash: text().notNull().default(""),
    actorType: actorTypeEnum().notNull().default("user"),
    actorId: text(),
    action: text().notNull(),
    resourceType: text().notNull(),
    resourceId: text().notNull(),
    ipAddress: text(),
    userAgent: text(),
    diff: jsonb().$type<Record<string, unknown>>(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("audit_event_workspace_created_idx").on(t.workspaceId, t.createdAt),
    index("audit_event_resource_idx").on(
      t.workspaceId,
      t.resourceType,
      t.resourceId,
    ),
    uniqueIndex("audit_event_workspace_seq_idx").on(
      t.workspaceId,
      t.sequenceNumber,
    ),
  ],
);

export const workspaceAbuseConfig = pgTable("workspace_abuse_config", {
  workspaceId: text()
    .primaryKey()
    .references(() => organization.id, { onDelete: "cascade" }),
  monthlySpendCapUsd: numeric({ precision: 10, scale: 4 }),
  ipRequestsPerMinute: integer(),
  sessionRequestsPerMinute: integer(),
  workspaceRequestsPerMinute: integer(),
  updatedBy: text().references(() => user.id, { onDelete: "set null" }),
  createdAt: timestamp().notNull().defaultNow(),
  updatedAt: timestamp()
    .notNull()
    .defaultNow()
    .$onUpdate(() => /* @__PURE__ */ new Date()),
});

/**
 * How the metered call ended: `completed` carries the provider's usage;
 * `aborted` (visitor disconnect, takeover, timeout) and `errored` carry an
 * estimate, since the provider bills the tokens it already processed.
 */
export const aiCostStatusEnum = pgEnum("ai_cost_status", [
  "completed",
  "aborted",
  "errored",
]);

export const aiCostEvent = pgTable(
  "ai_cost_event",
  {
    id: text().primaryKey().$defaultFn(generateId),
    workspaceId: text()
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    agentId: text().references(() => agent.id, { onDelete: "cascade" }),
    model: text().notNull(),
    promptTokens: integer().notNull(),
    completionTokens: integer().notNull(),
    estimatedCostUsd: numeric({ precision: 10, scale: 6 }).notNull(),
    status: aiCostStatusEnum().notNull().default("completed"),
    createdAt: timestamp().notNull().defaultNow(),
  },
  (t) => [
    index("ai_cost_event_workspace_created_idx").on(t.workspaceId, t.createdAt),
    index("ai_cost_event_agent_idx").on(t.agentId),
  ],
);

/**
 * Shared fixed-window rate-limit counters (API limiter and Better Auth).
 * One row per scope + key + window start, so every app instance enforces the
 * same limit. Rows are disposable: expired ones are pruned opportunistically
 * on write (see `consumeRateLimitBuckets` in `@workspace/db/rate-limit`).
 */
export const rateLimitBucket = pgTable(
  "rate_limit_bucket",
  {
    scope: text().notNull(),
    key: text().notNull(),
    windowStartMs: bigint({ mode: "number" }).notNull(),
    count: integer().notNull().default(0),
    maxCount: integer().notNull(),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.scope, t.key, t.windowStartMs] }),
    index("rate_limit_bucket_expires_at_idx").on(t.expiresAt),
  ],
);

export const auditEventRelations = relations(auditEvent, ({ one }) => ({
  workspace: one(organization, {
    fields: [auditEvent.workspaceId],
    references: [organization.id],
  }),
  actor: one(user, {
    fields: [auditEvent.actorId],
    references: [user.id],
  }),
}));

export const workspaceAbuseConfigRelations = relations(
  workspaceAbuseConfig,
  ({ one }) => ({
    workspace: one(organization, {
      fields: [workspaceAbuseConfig.workspaceId],
      references: [organization.id],
    }),
    updatedByUser: one(user, {
      fields: [workspaceAbuseConfig.updatedBy],
      references: [user.id],
    }),
  }),
);

/**
 * Stored objects whose database rows are already deleted (a PDPL subject
 * erase, issue #76): written in the same transaction that deletes the rows,
 * so a row never points at a missing file and no file outlives its erase.
 * The erase deletes them right after commit; the worker retries leftovers
 * with backoff. No foreign key: a pending deletion must outlive its
 * workspace's rows.
 */
export const storageDeletion = pgTable(
  "storage_deletion",
  {
    id: text().primaryKey().$defaultFn(generateId),
    workspaceId: text().notNull(),
    storagePath: text().notNull(),
    /** The erase receipt that queued it. */
    receiptId: text(),
    attempts: integer().notNull().default(0),
    // UTC, database clock: due time, or the lease of an attempt in flight.
    nextAttemptAt: timestamp()
      .notNull()
      .default(sql`(clock_timestamp() AT TIME ZONE 'utc')`),
    lastError: text(),
    createdAt: timestamp()
      .notNull()
      .default(sql`(clock_timestamp() AT TIME ZONE 'utc')`),
  },
  (t) => [
    uniqueIndex("storage_deletion_path_idx").on(t.storagePath),
    index("storage_deletion_due_idx").on(t.nextAttemptAt),
    index("storage_deletion_receipt_idx").on(t.receiptId),
  ],
);

export const aiCostEventRelations = relations(aiCostEvent, ({ one }) => ({
  workspace: one(organization, {
    fields: [aiCostEvent.workspaceId],
    references: [organization.id],
  }),
  agent: one(agent, {
    fields: [aiCostEvent.agentId],
    references: [agent.id],
  }),
}));

export const insertAuditEventSchema = createInsertSchema(auditEvent);
export const selectAuditEventSchema = createSelectSchema(auditEvent);

export const insertWorkspaceAbuseConfigSchema =
  createInsertSchema(workspaceAbuseConfig);
export const selectWorkspaceAbuseConfigSchema =
  createSelectSchema(workspaceAbuseConfig);

export const insertAiCostEventSchema = createInsertSchema(aiCostEvent);
export const selectAiCostEventSchema = createSelectSchema(aiCostEvent);

export type SelectAuditEvent = z.infer<typeof selectAuditEventSchema>;
export type SelectWorkspaceAbuseConfig = z.infer<
  typeof selectWorkspaceAbuseConfigSchema
>;
export type SelectAiCostEvent = z.infer<typeof selectAiCostEventSchema>;
