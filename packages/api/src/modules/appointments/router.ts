import { Hono } from "hono";
import * as z from "zod";

import { appointmentStatusEnum } from "@workspace/db/schema";
import { getLocaleFromRequest } from "@workspace/i18n/server";

import {
  enforceAuth,
  enforceVerifiedUserOnWrites,
  validate,
} from "../../middleware";
import { memberOf, staffActorOf } from "../leads/router";
import {
  APPOINTMENT_TRANSITIONS,
  applyAppointmentAction,
  getAppointment,
  listAppointments,
} from "./service";

import type { AppointmentAction } from "./service";
import type { User } from "@workspace/auth";

const id = z.string().trim().min(1).max(128);

const listAppointmentsQuerySchema = z.object({
  status: z.enum(appointmentStatusEnum.enumValues).optional(),
  agentId: id.optional(),
  conversationId: id.optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  cursor: z.string().min(1).max(512).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

const actionBodySchema = z.object({
  // ISO-8601 with an offset; stored as UTC.
  time: z.iso
    .datetime({ offset: true })
    .transform((v) => new Date(v))
    .optional(),
  note: z.string().trim().min(1).max(2000).optional(),
  // Confirm/reschedule even though another request holds the same time.
  override: z.boolean().optional(),
});

const ACTIONS = Object.keys(APPOINTMENT_TRANSITIONS) as AppointmentAction[];

export const appointmentsRouter = new Hono<{ Variables: { user: User } }>()
  .use(enforceAuth, enforceVerifiedUserOnWrites)
  .get(
    "/",
    memberOf,
    validate("query", listAppointmentsQuerySchema),
    async (c) =>
      c.json(
        await listAppointments({
          ...c.req.valid("query"),
          workspaceId: c.req.param("id") ?? "",
        }),
      ),
  )
  .get("/:appointmentId", memberOf, async (c) =>
    c.json({
      appointment: await getAppointment(
        c.req.param("id") ?? "",
        c.req.param("appointmentId"),
      ),
    }),
  )
  .post(
    "/:appointmentId/:action",
    memberOf,
    validate("param", z.object({ appointmentId: id, action: z.enum(ACTIONS) })),
    validate("json", actionBodySchema),
    async (c) => {
      const { appointmentId, action } = c.req.valid("param");
      return c.json(
        await applyAppointmentAction(
          staffActorOf(c),
          appointmentId,
          action,
          c.req.valid("json"),
          { requestLocale: getLocaleFromRequest(c.req.raw) },
        ),
      );
    },
  );
