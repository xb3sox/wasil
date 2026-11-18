import { relations } from "drizzle-orm";
import {
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  text,
  timestamp,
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

export const auditEvent = pgTable(
  "audit_event",
  {
    id: text().primaryKey().$defaultFn(generateId),
    workspaceId: text()
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    actorType: actorTypeEnum().notNull().default("user"),
    actorId: text().references(() => user.id, { onDelete: "set null" }),
    action: text().notNull(),
    resourceType: text().notNull(),
    resourceId: text().notNull(),
    ipAddress: text(),
    userAgent: text(),
    diff: jsonb().$type<Record<string, unknown>>(),
    createdAt: timestamp().notNull().defaultNow(),
  },
  (t) => [
    index("audit_event_workspace_created_idx").on(t.workspaceId, t.createdAt),
    index("audit_event_resource_idx").on(
      t.workspaceId,
      t.resourceType,
      t.resourceId,
    ),
  ],
);

export const aiCostEvent = pgTable(
  "ai_cost_event",
  {
    id: text().primaryKey().$defaultFn(generateId),
    workspaceId: text()
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    agentId: text()
      .notNull()
      .references(() => agent.id, { onDelete: "cascade" }),
    model: text().notNull(),
    promptTokens: integer().notNull(),
    completionTokens: integer().notNull(),
    estimatedCostUsd: numeric({ precision: 10, scale: 6 }).notNull(),
    createdAt: timestamp().notNull().defaultNow(),
  },
  (t) => [
    index("ai_cost_event_workspace_created_idx").on(t.workspaceId, t.createdAt),
    index("ai_cost_event_agent_idx").on(t.agentId),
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

export const insertAiCostEventSchema = createInsertSchema(aiCostEvent);
export const selectAiCostEventSchema = createSelectSchema(aiCostEvent);

export type SelectAuditEvent = z.infer<typeof selectAuditEventSchema>;
export type SelectAiCostEvent = z.infer<typeof selectAiCostEventSchema>;
