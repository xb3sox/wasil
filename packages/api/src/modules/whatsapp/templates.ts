/**
 * WhatsApp message templates (issue #66, slice 2): a per-connection list of
 * templates the workspace has had approved in Meta, entered by hand (syncing
 * from the Graph API is a follow-up). Only `approved` templates can be sent.
 *
 * Meta's rules used here (templates overview,
 * https://developers.facebook.com/documentation/business-messaging/whatsapp/templates/overview):
 * names are lowercase letters, digits and underscores (max 512); body
 * variables are positional `{{1}}`, `{{2}}`, ... numbered from 1 and filled
 * in order. Named variables are not supported here yet.
 */
import * as z from "zod";

import { and, asc, eq, ne } from "@workspace/db";
import {
  channelConnection,
  whatsappTemplate,
  whatsappTemplateAppointmentNoticeEnum,
  whatsappTemplateCategoryEnum,
  whatsappTemplateStatusEnum,
} from "@workspace/db/schema";
import { db } from "@workspace/db/server";
import { HttpStatusCode } from "@workspace/shared/constants";
import { HttpException } from "@workspace/shared/utils";

import { recordAuditEvent } from "../audit/service";

export const MAX_TEMPLATE_BODY_CHARS = 1024;
export const MAX_TEMPLATE_PARAMETER_CHARS = 1024;
const MAX_TEMPLATE_VARIABLES = 50;

/**
 * Values an appointment notice template is filled with, in order (#212):
 * `{{1}}` the appointment time, `{{2}}` its time zone, `{{3}}` the service.
 * A template mapped to an appointment action may use the first 1..3.
 */
export const APPOINTMENT_TEMPLATE_VARIABLES = [
  "time",
  "zone",
  "service",
] as const;

const PLACEHOLDER = /\{\{([^{}]*)\}\}/g;

/**
 * Number of positional variables in a body, or an error code when they are
 * not exactly `{{1}}`..`{{n}}` (each at least once, nothing else).
 */
export function countTemplateVariables(
  body: string,
): { ok: true; count: number } | { ok: false; error: string } {
  const seen = new Set<number>();
  for (const match of body.matchAll(PLACEHOLDER)) {
    const raw = (match[1] ?? "").trim();
    if (!/^[1-9]\d{0,2}$/.test(raw)) {
      return { ok: false, error: "template.invalid_variable" };
    }
    seen.add(Number(raw));
  }
  const count = seen.size;
  if (count > MAX_TEMPLATE_VARIABLES) {
    return { ok: false, error: "template.too_many_variables" };
  }
  for (let i = 1; i <= count; i += 1) {
    if (!seen.has(i)) {
      return { ok: false, error: "template.variables_not_sequential" };
    }
  }
  return { ok: true, count };
}

/** The text the customer sees, stored as the message content. */
export function renderTemplateBody(body: string, values: string[]): string {
  return body.replace(PLACEHOLDER, (whole, raw: string) => {
    const index = Number(raw.trim()) - 1;
    return values[index] ?? whole;
  });
}

export const templateNameSchema = z
  .string()
  .trim()
  .regex(/^[a-z0-9_]{1,512}$/, "Lowercase letters, digits and underscores");

/** Meta language codes: `ar`, `en`, `en_US`, `pt_BR`, ... */
export const templateLanguageSchema = z
  .string()
  .trim()
  .regex(/^[a-z]{2,3}(_[A-Z]{2})?$/, "Language code like en or en_US");

const bodySchema = z
  .string()
  .trim()
  .min(1)
  .max(MAX_TEMPLATE_BODY_CHARS)
  .superRefine((body, ctx) => {
    const result = countTemplateVariables(body);
    if (!result.ok) ctx.addIssue({ code: "custom", message: result.error });
  });

const templateFields = z.object({
  name: templateNameSchema,
  languageCode: templateLanguageSchema,
  category: z.enum(whatsappTemplateCategoryEnum.enumValues),
  bodyText: bodySchema,
  status: z.enum(whatsappTemplateStatusEnum.enumValues),
  /** The staff appointment action this template carries; null: none. */
  appointmentNotice: z
    .enum(whatsappTemplateAppointmentNoticeEnum.enumValues)
    .nullable(),
});

export const createTemplateSchema = templateFields.extend({
  status: templateFields.shape.status.default("approved"),
  appointmentNotice: templateFields.shape.appointmentNotice.default(null),
});

// No defaults here: an omitted field is left unchanged.
export const updateTemplateSchema = templateFields
  .partial()
  .refine((v) => Object.values(v).some((field) => field !== undefined), {
    message: "Nothing to update",
  });

/**
 * Values for a template send. Meta rejects parameters with newlines or tabs
 * (unverified in this repo against a live account), so they are refused here.
 */
export const templateParameterSchema = z
  .string()
  .trim()
  .min(1)
  .max(MAX_TEMPLATE_PARAMETER_CHARS)
  .refine((v) => !/[\n\r\t]/.test(v), "No line breaks or tabs");

type TemplateRow = typeof whatsappTemplate.$inferSelect;

export function serializeTemplate(row: TemplateRow) {
  return {
    id: row.id,
    connectionId: row.connectionId,
    name: row.name,
    languageCode: row.languageCode,
    category: row.category,
    bodyText: row.bodyText,
    variableCount: row.variableCount,
    status: row.status,
    appointmentNotice: row.appointmentNotice,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function notFound(what: string) {
  return new HttpException(HttpStatusCode.NOT_FOUND, {
    code: "error.not_found",
    message: `${what} not found`,
  });
}

function duplicate(): HttpException {
  return new HttpException(HttpStatusCode.CONFLICT, {
    code: "whatsapp.template_exists",
    message: "A template with this name and language already exists",
  });
}

function rethrowDuplicate(error: unknown): never {
  const cause = (error as { cause?: { code?: unknown } } | null)?.cause;
  if (cause?.code === "23505") throw duplicate();
  throw error;
}

async function assertConnection(workspaceId: string, connectionId: string) {
  const [row] = await db
    .select({ id: channelConnection.id })
    .from(channelConnection)
    .where(
      and(
        eq(channelConnection.id, connectionId),
        eq(channelConnection.workspaceId, workspaceId),
      ),
    )
    .limit(1);
  if (!row) throw notFound("WhatsApp connection");
}

export async function listTemplates(workspaceId: string, connectionId: string) {
  await assertConnection(workspaceId, connectionId);
  const rows = await db
    .select()
    .from(whatsappTemplate)
    .where(
      and(
        eq(whatsappTemplate.workspaceId, workspaceId),
        eq(whatsappTemplate.connectionId, connectionId),
      ),
    )
    .orderBy(asc(whatsappTemplate.name), asc(whatsappTemplate.languageCode));
  return rows.map(serializeTemplate);
}

/** A template of this workspace and connection, or 404. */
export async function findTemplate(
  executor: Pick<typeof db, "select">,
  workspaceId: string,
  connectionId: string,
  templateId: string,
) {
  const [row] = await executor
    .select()
    .from(whatsappTemplate)
    .where(
      and(
        eq(whatsappTemplate.id, templateId),
        eq(whatsappTemplate.workspaceId, workspaceId),
        eq(whatsappTemplate.connectionId, connectionId),
      ),
    )
    .limit(1);
  if (!row) throw notFound("Template");
  return row;
}

export interface TemplateActor {
  workspaceId: string;
  userId: string;
  ipAddress?: string | null;
  userAgent?: string | null;
}

function auditTemplate(
  actor: TemplateActor,
  action: string,
  resourceId: string,
  diff: Record<string, unknown>,
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
) {
  return recordAuditEvent(
    {
      workspaceId: actor.workspaceId,
      actorType: "user",
      actorId: actor.userId,
      action,
      resourceType: "whatsapp_template",
      resourceId,
      ipAddress: actor.ipAddress ?? null,
      userAgent: actor.userAgent ?? null,
      diff,
    },
    tx,
  );
}

type TemplateTx = Parameters<Parameters<typeof db.transaction>[0]>[0];

function variableCountOf(bodyText: string): number {
  const result = countTemplateVariables(bodyText);
  // The schema already refused invalid bodies.
  return result.ok ? result.count : 0;
}

/**
 * Keeps one template per connection, appointment action and language: the
 * template being saved takes the mapping over from any other (run before the
 * write). Refuses a body with more variables than a notice can fill.
 */
async function claimAppointmentNotice(
  tx: TemplateTx,
  target: Pick<
    TemplateRow,
    | "workspaceId"
    | "connectionId"
    | "languageCode"
    | "appointmentNotice"
    | "variableCount"
  > & { id?: string },
) {
  if (!target.appointmentNotice) return;
  if (target.variableCount > APPOINTMENT_TEMPLATE_VARIABLES.length) {
    throw new HttpException(HttpStatusCode.BAD_REQUEST, {
      code: "whatsapp.template_appointment_variables",
      message: `An appointment notice template can use at most ${APPOINTMENT_TEMPLATE_VARIABLES.length} variables: time, time zone, service`,
    });
  }
  await tx
    .update(whatsappTemplate)
    .set({ appointmentNotice: null })
    .where(
      and(
        eq(whatsappTemplate.workspaceId, target.workspaceId),
        eq(whatsappTemplate.connectionId, target.connectionId),
        eq(whatsappTemplate.languageCode, target.languageCode),
        eq(whatsappTemplate.appointmentNotice, target.appointmentNotice),
        ...(target.id ? [ne(whatsappTemplate.id, target.id)] : []),
      ),
    );
}

export async function createTemplate(
  actor: TemplateActor,
  connectionId: string,
  input: z.infer<typeof createTemplateSchema>,
) {
  await assertConnection(actor.workspaceId, connectionId);
  return db
    .transaction(async (tx) => {
      await claimAppointmentNotice(tx, {
        workspaceId: actor.workspaceId,
        connectionId,
        languageCode: input.languageCode,
        appointmentNotice: input.appointmentNotice,
        variableCount: variableCountOf(input.bodyText),
      });
      const [row] = await tx
        .insert(whatsappTemplate)
        .values({
          workspaceId: actor.workspaceId,
          connectionId,
          ...input,
          variableCount: variableCountOf(input.bodyText),
          createdBy: actor.userId,
        })
        .returning();
      if (!row) throw new Error("Failed to create template");
      await auditTemplate(
        actor,
        "whatsapp.template_created",
        row.id,
        {
          connectionId,
          name: row.name,
          languageCode: row.languageCode,
          status: row.status,
          appointmentNotice: row.appointmentNotice,
        },
        tx,
      );
      return serializeTemplate(row);
    })
    .catch(rethrowDuplicate);
}

export async function updateTemplate(
  actor: TemplateActor,
  connectionId: string,
  templateId: string,
  input: z.infer<typeof updateTemplateSchema>,
) {
  const existing = await findTemplate(
    db,
    actor.workspaceId,
    connectionId,
    templateId,
  );
  return db
    .transaction(async (tx) => {
      await claimAppointmentNotice(tx, {
        id: existing.id,
        workspaceId: actor.workspaceId,
        connectionId,
        languageCode: input.languageCode ?? existing.languageCode,
        appointmentNotice:
          input.appointmentNotice === undefined
            ? existing.appointmentNotice
            : input.appointmentNotice,
        variableCount:
          input.bodyText === undefined
            ? existing.variableCount
            : variableCountOf(input.bodyText),
      });
      const [row] = await tx
        .update(whatsappTemplate)
        .set({
          ...input,
          ...(input.bodyText !== undefined
            ? { variableCount: variableCountOf(input.bodyText) }
            : {}),
        })
        .where(
          and(
            eq(whatsappTemplate.id, existing.id),
            eq(whatsappTemplate.workspaceId, actor.workspaceId),
          ),
        )
        .returning();
      if (!row) throw notFound("Template");
      await auditTemplate(
        actor,
        "whatsapp.template_updated",
        row.id,
        {
          connectionId,
          from: {
            name: existing.name,
            languageCode: existing.languageCode,
            status: existing.status,
            appointmentNotice: existing.appointmentNotice,
          },
          to: {
            name: row.name,
            languageCode: row.languageCode,
            status: row.status,
            appointmentNotice: row.appointmentNotice,
          },
          bodyChanged: existing.bodyText !== row.bodyText,
        },
        tx,
      );
      return serializeTemplate(row);
    })
    .catch(rethrowDuplicate);
}

export async function deleteTemplate(
  actor: TemplateActor,
  connectionId: string,
  templateId: string,
) {
  const existing = await findTemplate(
    db,
    actor.workspaceId,
    connectionId,
    templateId,
  );
  await db.transaction(async (tx) => {
    await tx
      .delete(whatsappTemplate)
      .where(
        and(
          eq(whatsappTemplate.id, existing.id),
          eq(whatsappTemplate.workspaceId, actor.workspaceId),
        ),
      );
    await auditTemplate(
      actor,
      "whatsapp.template_deleted",
      existing.id,
      {
        connectionId,
        name: existing.name,
        languageCode: existing.languageCode,
      },
      tx,
    );
  });
}
