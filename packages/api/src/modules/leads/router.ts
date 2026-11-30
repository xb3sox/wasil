import { Hono } from "hono";
import * as z from "zod";

import {
  enforceAuth,
  enforceMembership,
  enforceVerifiedUserOnWrites,
  validate,
} from "../../middleware";
import { extractRequestAuditMeta } from "../audit/service";
import { getLead, LEAD_STATUSES, listLeads, updateLead } from "./service";

import type { StaffActor } from "./service";
import type { User } from "@workspace/auth";
import type { Context, Next } from "hono";

const id = z.string().trim().min(1).max(128);

const listLeadsQuerySchema = z.object({
  status: z.enum(LEAD_STATUSES).optional(),
  agentId: id.optional(),
  conversationId: id.optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  q: z.string().trim().min(1).max(120).optional(),
  cursor: z.string().min(1).max(512).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

const optionalText = (max: number) =>
  z.string().trim().min(1).max(max).nullable().optional();

const updateLeadSchema = z
  .object({
    status: z.enum(LEAD_STATUSES).optional(),
    name: optionalText(120),
    phone: optionalText(32),
    email: z.email().max(254).toLowerCase().nullable().optional(),
    company: optionalText(160),
    interest: optionalText(500),
    notes: optionalText(4000),
    assignedUserId: id.nullable().optional(),
  })
  .refine((v) => Object.values(v).some((value) => value !== undefined), {
    message: "Nothing to update",
  });

/** Any workspace member works leads (same gate as the inbox). */
export const memberOf = <P extends string>(
  c: Context<{ Variables: { user: User } }, P>,
  next: Next,
) => enforceMembership({ organizationId: c.req.param("id") ?? "" })(c, next);

export function staffActorOf(
  c: Context<{ Variables: { user: User } }>,
): StaffActor {
  return {
    workspaceId: c.req.param("id") ?? "",
    userId: c.var.user.id,
    ...extractRequestAuditMeta(c),
  };
}

export const leadsRouter = new Hono<{ Variables: { user: User } }>()
  .use(enforceAuth, enforceVerifiedUserOnWrites)
  .get("/", memberOf, validate("query", listLeadsQuerySchema), async (c) =>
    c.json(
      await listLeads({
        ...c.req.valid("query"),
        workspaceId: c.req.param("id") ?? "",
      }),
    ),
  )
  .get("/:leadId", memberOf, async (c) =>
    c.json({
      lead: await getLead(c.req.param("id") ?? "", c.req.param("leadId")),
    }),
  )
  .patch("/:leadId", memberOf, validate("json", updateLeadSchema), async (c) =>
    c.json({
      lead: await updateLead(
        staffActorOf(c),
        c.req.param("leadId"),
        c.req.valid("json"),
      ),
    }),
  );
