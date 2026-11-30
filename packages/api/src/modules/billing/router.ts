import { Hono } from "hono";
import { createMiddleware } from "hono/factory";

import { Permissions, User } from "@workspace/auth";
import * as mobile from "@workspace/billing-mobile/server";
import {
  checkoutSchema,
  getBillingPortalSchema,
  getSummarySchema,
  getUsageSchema,
} from "@workspace/billing-web/schema";
import * as web from "@workspace/billing-web/server";
import {
  getCustomersByReferenceId,
  getCustomersWithPurchasesByReferenceId,
} from "@workspace/billing/server";

import {
  enforceAuth,
  enforceVerifiedUser,
  enforceOrganizationPermission,
  validate,
} from "../../middleware";
import { extractRequestAuditMeta } from "../audit/service";
import { auditPaymentEvent, recordBillingAudit } from "./audit";
import {
  getWorkspaceQuotaUsage,
  resolveBillingStatus,
  resolveWorkspaceEntitlements,
} from "./entitlements";

const enforceAccessToReference = (permissions: Permissions["billing"]) =>
  createMiddleware<
    {
      Variables: {
        user: User;
      };
    },
    string,
    {
      out: {
        json: {
          referenceId?: string;
        };
      };
    }
  >(async (c, next) => {
    const referenceId =
      c.req.valid("json")?.referenceId ??
      c.req.query("referenceId") ??
      c.var.user.id;
    const user = c.var.user;

    if (referenceId === user.id) {
      return next();
    }

    return enforceOrganizationPermission({
      organizationId: referenceId,
      permissions: {
        billing: permissions,
      },
    })(c, next);
  });

export const billingRouter = new Hono()
  .get(
    "/summary",
    validate("query", getSummarySchema),
    enforceAuth,
    enforceAccessToReference(["read"]),
    async (c) =>
      c.json(
        await getCustomersWithPurchasesByReferenceId(
          c.req.valid("query").referenceId ?? c.var.user.id,
        ),
      ),
  )
  .get(
    "/entitlements",
    validate("query", getSummarySchema),
    enforceAuth,
    enforceAccessToReference(["read"]),
    async (c) => {
      const workspaceId = c.req.valid("query").referenceId ?? c.var.user.id;
      const [{ plan, limits, customers }, usage] = await Promise.all([
        resolveWorkspaceEntitlements(workspaceId),
        getWorkspaceQuotaUsage(workspaceId),
      ]);
      const billing = await resolveBillingStatus(customers, plan);
      return c.json({ plan, limits, usage, billing });
    },
  )
  .get(
    "/usage/:meterId",
    validate("query", getUsageSchema),
    enforceAuth,
    enforceAccessToReference(["read"]),
    async (c) => {
      const customers = await getCustomersByReferenceId(
        c.req.valid("query").referenceId,
        {
          provider: web.provider,
        },
      );

      const usage = await Promise.all(
        customers.map(async (customer) =>
          web.getUsage({
            ...c.req.valid("query"),
            meterId: c.req.param("meterId"),
            externalId: customer.externalId,
          }),
        ),
      );

      return c.json({
        usage: usage.reduce((acc, curr) => acc + curr.usage, 0),
      });
    },
  )
  .post(
    "/checkout",
    validate("json", checkoutSchema),
    enforceAuth,
    enforceVerifiedUser,
    enforceAccessToReference(["create"]),
    async (c) => {
      const input = c.req.valid("json");
      const result = await web.checkout({ user: c.var.user, ...input });
      await recordBillingAudit({
        referenceId: input.referenceId,
        actorId: c.var.user.id,
        ...extractRequestAuditMeta(c),
        action: "billing.checkout.created",
        resourceType: "billing_checkout",
        resourceId: input.variant.id,
        diff: { provider: web.provider, variantId: input.variant.id },
      });
      return c.json(result);
    },
  )
  .get(
    "/portal",
    validate("query", getBillingPortalSchema),
    enforceAuth,
    enforceVerifiedUser,
    enforceAccessToReference(["update", "delete"]),
    async (c) =>
      c.json(
        await web.getBillingPortal({
          user: c.var.user,
          ...c.req.valid("query"),
        }),
      ),
  )
  .post(`/webhook/${web.provider}`, (c) =>
    web.webhookHandler(c.req.raw, { onPaymentEvent: auditPaymentEvent }),
  )
  .post(`/webhook/${mobile.provider}`, (c) => mobile.webhookHandler(c.req.raw));
