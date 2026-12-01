import { Hono } from "hono";
import * as z from "zod";

import { MemberRole } from "@workspace/auth";
import { HttpStatusCode } from "@workspace/shared/constants";
import { logger } from "@workspace/shared/logger";
import { HttpException } from "@workspace/shared/utils";

import {
  enforceAuth,
  enforceMembership,
  enforceVerifiedUser,
  validate,
} from "../../middleware";
import { normalizePhone } from "../chat/directives";
import { exportSubject, previewSubject } from "./subject";

import type { PrivacyActor } from "./subject";
import type { User } from "@workspace/auth";
import type { Context, Next } from "hono";

const id = z.string().trim().min(1).max(128);

// The identifier travels in a POST body only: request URLs are logged.
const lookupSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("email"), value: z.email().max(254) }),
  z.object({
    type: z.literal("phone"),
    value: z
      .string()
      .trim()
      .max(32)
      .refine((value) => normalizePhone(value) !== null),
  }),
  z.object({ type: z.literal("contactId"), value: id }),
  z.object({ type: z.literal("conversationId"), value: id }),
]);

/**
 * The records the owner picked from an email / phone lookup's candidates
 * (a lookup by id needs none).
 */
const selectSchema = z
  .object({
    contactIds: z.array(id).max(1_000).default([]),
    conversationIds: z.array(id).max(1_000).default([]),
    leadIds: z.array(id).max(1_000).default([]),
  })
  .optional();

const lookupBodySchema = z.object({
  lookup: lookupSchema,
  select: selectSchema,
});

const exportBodySchema = z.object({
  lookup: lookupSchema,
  select: selectSchema,
  /** The previous page's `next` (an opaque signed token). */
  continueFrom: z.string().min(1).max(8_192).optional(),
});

/** Owners and admins only: these routes read a person's data. */
const adminOf = <P extends string>(
  c: Context<{ Variables: { user: User } }, P>,
  next: Next,
) =>
  enforceMembership({
    organizationId: c.req.param("id") ?? "",
    role: MemberRole.ADMIN,
  })(c, next);

/** The Postgres error code (SQLSTATE) behind a wrapped query error. */
function sqlStateOf(error: unknown): string | undefined {
  for (let e: unknown = error; e instanceof Error; e = e.cause) {
    if ("code" in e && typeof e.code === "string") return e.code;
  }
  return undefined;
}

/**
 * A failed query's error carries its bound parameters (the email or phone
 * typed): it never reaches the shared error handler, logs or monitoring.
 * Only the SQLSTATE is logged.
 */
async function withoutQueryDetails<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof HttpException) throw error;
    logger.error({ sqlState: sqlStateOf(error) }, "privacy.subject_failed");
    throw new HttpException(HttpStatusCode.INTERNAL_SERVER_ERROR, {
      code: "privacy.subject_failed",
      message: "Could not read this person's data; try again",
    });
  }
}

function actorOf(c: Context<{ Variables: { user: User } }>): PrivacyActor {
  return {
    workspaceId: c.req.param("id") ?? "",
    userId: c.var.user.id,
  };
}

/**
 * PDPL data-subject export (#76): the API behind the coming privacy
 * settings page. Read-only.
 */
export const privacyRouter = new Hono<{ Variables: { user: User } }>()
  .use(enforceAuth, enforceVerifiedUser)
  .post(
    "/subject/preview",
    adminOf,
    validate("json", lookupBodySchema),
    async (c) => {
      const { lookup, select } = c.req.valid("json");
      c.header("cache-control", "no-store");
      return c.json(
        await withoutQueryDetails(() =>
          previewSubject(actorOf(c), lookup, select),
        ),
      );
    },
  )
  .post(
    "/subject/export",
    adminOf,
    validate("json", exportBodySchema),
    async (c) => {
      const { lookup, select, continueFrom } = c.req.valid("json");
      const result = await withoutQueryDetails(() =>
        exportSubject(actorOf(c), lookup, { select, continueFrom }),
      );
      if (!result) {
        throw new HttpException(HttpStatusCode.NOT_FOUND, {
          code: "privacy.subject_not_found",
          message: "No data found for this person",
        });
      }
      c.header(
        "content-disposition",
        `attachment; filename="subject-export-${result.receiptId}.json"`,
      );
      c.header("cache-control", "no-store");
      return c.json(result);
    },
  );
