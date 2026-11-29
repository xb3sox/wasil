import { relations } from "drizzle-orm";
import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  unique,
} from "drizzle-orm/pg-core";

import { generateId } from "@workspace/shared/utils";

import {
  createInsertSchema,
  createSelectSchema,
  createUpdateSchema,
} from "../lib/zod";

import type * as z from "zod";

export const subscriptionStatusEnum = pgEnum("subscription_status", [
  "active",
  "canceled",
  "incomplete",
  "incomplete_expired",
  "past_due",
  "paused",
  "trialing",
  "unpaid",
]);

export const paymentStatusEnum = pgEnum("payment_status", [
  "pending",
  "succeeded",
  "failed",
]);

export const customer = pgTable(
  "customer",
  {
    id: text().primaryKey().$defaultFn(generateId),
    referenceId: text().notNull(),
    externalId: text().notNull(),
    provider: text().notNull(),
    createdAt: timestamp().notNull().defaultNow(),
    updatedAt: timestamp()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    unique().on(t.referenceId, t.provider),
    unique().on(t.externalId, t.provider),
  ],
);

export const subscription = pgTable(
  "subscription",
  {
    id: text().primaryKey().$defaultFn(generateId),
    customerId: text()
      .references(() => customer.id, {
        onDelete: "cascade",
      })
      .notNull(),
    externalId: text().notNull(),
    variantId: text().notNull(),
    status: subscriptionStatusEnum().notNull(),
    store: text().notNull(),
    periodStartsAt: timestamp().notNull(),
    periodEndsAt: timestamp().notNull(),
    trialStartsAt: timestamp(),
    trialEndsAt: timestamp(),
    createdAt: timestamp().notNull().defaultNow(),
    updatedAt: timestamp()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    unique().on(t.externalId, t.store),
    index("subscription_customerId_idx").on(t.customerId),
  ],
);

export const order = pgTable(
  "order",
  {
    id: text().primaryKey().$defaultFn(generateId),
    customerId: text()
      .references(() => customer.id, {
        onDelete: "cascade",
      })
      .notNull(),
    externalId: text().notNull(),
    variantId: text().notNull(),
    status: paymentStatusEnum().notNull(),
    store: text().notNull(),
    createdAt: timestamp().notNull().defaultNow(),
    updatedAt: timestamp()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    unique().on(t.externalId, t.store),
    index("order_customerId_idx").on(t.customerId),
  ],
);

export const paymentAttemptStatusEnum = pgEnum("payment_attempt_status", [
  "pending",
  "paid",
  "failed",
  "refunded",
  "voided",
  "rejected",
]);

/**
 * One server-priced checkout for a gateway provider that has no native
 * subscriptions (Moyasar). The provider invoice id binds a webhook back to the
 * tenant; money is integer minor units (halalas for SAR), never floats.
 */
export const paymentAttempt = pgTable(
  "payment_attempt",
  {
    id: text().primaryKey().$defaultFn(generateId),
    provider: text().notNull(),
    referenceId: text().notNull(),
    variantId: text().notNull(),
    amount: integer().notNull(),
    currency: text().notNull(),
    /** Recurring interval of the purchased period; null for one-time. */
    interval: text(),
    status: paymentAttemptStatusEnum().notNull().default("pending"),
    providerInvoiceId: text(),
    providerPaymentId: text(),
    failureReason: text(),
    subscriptionId: text().references(() => subscription.id, {
      onDelete: "set null",
    }),
    orderId: text().references(() => order.id, { onDelete: "set null" }),
    paidAt: timestamp(),
    createdAt: timestamp().notNull().defaultNow(),
    updatedAt: timestamp()
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    unique().on(t.provider, t.providerInvoiceId),
    unique().on(t.provider, t.providerPaymentId),
    index("payment_attempt_reference_idx").on(t.referenceId),
    check("payment_attempt_amount_positive", sql`${t.amount} > 0`),
  ],
);

export const customerRelations = relations(customer, ({ many }) => ({
  subscriptions: many(subscription),
  orders: many(order),
}));

export const subscriptionRelations = relations(subscription, ({ one }) => ({
  customer: one(customer, {
    fields: [subscription.customerId],
    references: [customer.id],
  }),
}));

export const orderRelations = relations(order, ({ one }) => ({
  customer: one(customer, {
    fields: [order.customerId],
    references: [customer.id],
  }),
}));

export const insertCustomerSchema = createInsertSchema(customer);
export const selectCustomerSchema = createSelectSchema(customer);
export const updateCustomerSchema = createUpdateSchema(customer);

export const insertSubscriptionSchema = createInsertSchema(subscription);
export const selectSubscriptionSchema = createSelectSchema(subscription);
export const updateSubscriptionSchema = createUpdateSchema(subscription);

export const insertOrderSchema = createInsertSchema(order);
export const selectOrderSchema = createSelectSchema(order);
export const updateOrderSchema = createUpdateSchema(order);

export type SelectCustomer = z.infer<typeof selectCustomerSchema>;
export type InsertCustomer = z.infer<typeof insertCustomerSchema>;
export type UpdateCustomer = z.infer<typeof updateCustomerSchema>;

export type SelectSubscription = z.infer<typeof selectSubscriptionSchema>;
export type InsertSubscription = z.infer<typeof insertSubscriptionSchema>;
export type UpdateSubscription = z.infer<typeof updateSubscriptionSchema>;

export type SelectPaymentAttempt = typeof paymentAttempt.$inferSelect;
export type InsertPaymentAttempt = typeof paymentAttempt.$inferInsert;

export type SelectOrder = z.infer<typeof selectOrderSchema>;
export type InsertOrder = z.infer<typeof insertOrderSchema>;
export type UpdateOrder = z.infer<typeof updateOrderSchema>;
