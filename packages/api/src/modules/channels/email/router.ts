import { Hono } from "hono";
import * as z from "zod";

import { MemberRole } from "@workspace/auth";
import { and, desc, eq } from "@workspace/db";
import { emailChannel } from "@workspace/db/schema";
import { db } from "@workspace/db/server";
import { HttpStatusCode } from "@workspace/shared/constants";
import { logger } from "@workspace/shared/logger";
import { HttpException } from "@workspace/shared/utils";

import { env } from "../../../env";
import {
  enforceAuth,
  enforceMembership,
  enforceVerifiedUserOnWrites,
  localize,
  validate,
} from "../../../middleware";
import { onError } from "../../../utils/on-error";
import {
  checkAndConsumeRateLimits,
  extractClientIpFromContext,
  rateLimitIpKey,
  throwRateLimitExceeded,
} from "../../abuse/rate-limiter";
import { extractRequestAuditMeta, recordAuditEvent } from "../../audit/service";
import { assertAgentInWorkspace } from "../../chat/service";
import { isAuthenticInboundDelivery } from "./inbound-auth";
import { parseInboundEmail, parseMailbox } from "./parse";
import {
  findChannelByToken,
  generateInboundToken,
  hashInboundToken,
  runEmailAiTurn,
  sendEmailReply,
  storeInboundEmail,
} from "./service";

import type { AutoReplyCaps, EmailChannelRow, EmailSender } from "./service";
import type { User } from "@workspace/auth";
import type { Context, Next } from "hono";

const INBOUND_PER_IP_PER_MINUTE = 120;
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{16,128}$/;

/** Runs post-ack work (AI turns). Tests inject one they can await. */
export type EmailBackgroundScheduler = (task: () => Promise<void>) => void;

function logTurnFailure(error: unknown): void {
  logger.error({ error: (error as Error)?.name }, "Email AI turn failed");
}

const runDetached: EmailBackgroundScheduler = (task) => {
  void task().catch(logTurnFailure);
};

/**
 * Keeps the AI turn alive after the ack through the runtime's `waitUntil`
 * (Next.js maps it to `after`); false when there is no execution context.
 */
function scheduleWithContext(c: Context, task: () => Promise<void>): boolean {
  let executionCtx: Context["executionCtx"] | null = null;
  try {
    executionCtx = c.executionCtx;
  } catch {
    // Node / test runtime: no execution context.
  }
  if (!executionCtx) return false;
  executionCtx.waitUntil(task().catch(logTurnFailure));
  return true;
}

function notFound(): HttpException {
  return new HttpException(HttpStatusCode.NOT_FOUND, {
    code: "error.not_found",
    message: "Not found",
  });
}

function unauthenticated(): HttpException {
  return new HttpException(HttpStatusCode.UNAUTHORIZED, {
    code: "email.inbound_unauthenticated",
    message: "Inbound email delivery is not authenticated",
  });
}

function parseJson(raw: Uint8Array): unknown {
  try {
    return JSON.parse(new TextDecoder().decode(raw));
  } catch {
    return null;
  }
}

/** Text fields of a form body (attachments are not read). */
function formFields(form: FormData): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const [name, value] of form.entries()) {
    if (typeof value === "string") fields[name] = value;
  }
  return fields;
}

const INBOUND_TOKEN_IN_PATH = /(\/channels\/email\/inbound\/)[^/?#\s]+/g;

/** Request-log redaction: the inbound token in the URL is a credential. */
export function redactInboundToken(line: string): string {
  return line.replace(INBOUND_TOKEN_IN_PATH, "$1[REDACTED]");
}

/**
 * Public inbound parse webhook: `POST /inbound/:token` with a JSON or form
 * body (see `parse.ts`). The delivery must prove the deployment secret
 * (`inbound-auth.ts`); the token in the URL then identifies the inbox. The
 * 200 ack goes out once the email is stored; the AI turn runs after it.
 */
export function createEmailInboundRouter(
  options: {
    schedule?: EmailBackgroundScheduler;
    send?: EmailSender;
    caps?: AutoReplyCaps;
  } = {},
) {
  return new Hono()
    .use(localize)
    .onError(onError)
    .post("/inbound/:token", async (c) => {
      const ipKey = rateLimitIpKey(extractClientIpFromContext(c));
      if (ipKey !== null) {
        const outcome = await checkAndConsumeRateLimits([
          {
            scope: "ip",
            key: `email:inbound:ip:${ipKey}`,
            limit: INBOUND_PER_IP_PER_MINUTE,
            windowMs: 60_000,
          },
        ]);
        if (!outcome.allowed && outcome.exceeded) {
          throwRateLimitExceeded(outcome.exceeded);
        }
      }

      // Proof of the deployment secret comes before any lookup: the URL
      // token alone is known to workspace admins (issue #459).
      const secret = env.EMAIL_INBOUND_SECRET;
      if (!secret) {
        throw new HttpException(HttpStatusCode.SERVICE_UNAVAILABLE, {
          code: "email.inbound_unconfigured",
          message: "Inbound email is not configured",
        });
      }
      const timestamp = c.req.header("x-wasil-timestamp");
      const signature = c.req.header("x-wasil-signature");
      const authorization = c.req.header("authorization");
      // No credentials at all: refuse before buffering the (large) body.
      if (!(timestamp && signature) && !authorization) throw unauthenticated();
      const rawBody = new Uint8Array(await c.req.arrayBuffer());
      if (
        !isAuthenticInboundDelivery({
          rawBody,
          timestamp,
          signature,
          authorization,
          secret,
        })
      ) {
        throw unauthenticated();
      }

      const token = c.req.param("token");
      if (!TOKEN_PATTERN.test(token)) throw notFound();
      const channel = await findChannelByToken(token);
      if (!channel) throw notFound();
      if (channel.status === "disabled") {
        throw new HttpException(HttpStatusCode.FORBIDDEN, {
          code: "email.channel_disabled",
          message: "This email inbox is disabled",
        });
      }

      const isJson = (c.req.header("content-type") ?? "").includes(
        "application/json",
      );
      // The bytes were read once for the signature; parse those same bytes.
      const body: unknown = isJson
        ? parseJson(rawBody)
        : await new Request("http://inbound.local", {
            method: "POST",
            headers: { "content-type": c.req.header("content-type") ?? "" },
            body: rawBody,
          })
            .formData()
            .then(formFields)
            .catch(() => null);
      const email = parseInboundEmail(body, isJson ? "json" : "form");
      if (!email) {
        throw new HttpException(HttpStatusCode.BAD_REQUEST, {
          code: "email.invalid_payload",
          message: "Not a usable inbound email",
        });
      }
      // Our own address writing to itself would loop.
      if (email.from === channel.address) {
        return c.json({ received: true, stored: false }, 200);
      }

      const stored = await storeInboundEmail(channel, email);
      if (!stored) return c.json({ received: true, stored: false }, 200);

      const task = async () => {
        // Post-stream work (usage writes) stays inside the turn's lifetime.
        const pending: Array<Promise<unknown>> = [];
        try {
          await runEmailAiTurn(channel, stored, {
            send: options.send,
            caps: options.caps,
            waitUntil: (work) => {
              pending.push(work);
            },
          });
        } finally {
          await Promise.allSettled(pending);
        }
      };
      if (options.schedule) options.schedule(task);
      else if (!scheduleWithContext(c, task)) runDetached(task);
      return c.json(
        {
          received: true,
          stored: true,
          conversationId: stored.conversationId,
        },
        200,
      );
    });
}

export const emailInboundRouter = createEmailInboundRouter();

const createInboxSchema = z.object({
  agentId: z.string().trim().min(1).max(128),
  address: z.string().trim().max(320),
  replyMode: z.enum(["draft", "auto"]).default("draft"),
});

const updateInboxSchema = z
  .object({
    agentId: z.string().trim().min(1).max(128).optional(),
    replyMode: z.enum(["draft", "auto"]).optional(),
    status: z.enum(["connected", "disabled"]).optional(),
  })
  .refine((v) => Object.values(v).some((field) => field !== undefined), {
    message: "Nothing to update",
  });

const approveDraftSchema = z.object({
  content: z.string().trim().min(1).max(20_000).optional(),
});

const memberAtLeast =
  (role: MemberRole) =>
  <P extends string>(
    c: Context<{ Variables: { user: User } }, P>,
    next: Next,
  ) =>
    enforceMembership({ organizationId: c.req.param("id") ?? "", role })(
      c,
      next,
    );

/** Never exposes the inbound token: only its hash is stored. */
function serializeInbox(row: EmailChannelRow) {
  return {
    id: row.id,
    agentId: row.agentId,
    address: row.address,
    replyMode: row.replyMode,
    status: row.status,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function rethrowConflict(error: unknown): never {
  const cause = (error as { cause?: { code?: unknown } } | null)?.cause;
  if (cause?.code !== "23505") throw error;
  throw new HttpException(HttpStatusCode.CONFLICT, {
    code: "email.address_taken",
    message: "This support address is already connected",
  });
}

/**
 * Staff API: `/api/organizations/:id/channels/email`. Admins manage inboxes;
 * members approve drafts.
 */
export function createEmailChannelRouter(options: { send?: EmailSender } = {}) {
  return new Hono<{ Variables: { user: User } }>()
    .use(enforceAuth, enforceVerifiedUserOnWrites)
    .get("/inboxes", memberAtLeast(MemberRole.ADMIN), async (c) => {
      const rows = await db
        .select()
        .from(emailChannel)
        .where(eq(emailChannel.workspaceId, c.req.param("id") ?? ""))
        .orderBy(desc(emailChannel.createdAt));
      return c.json({ inboxes: rows.map(serializeInbox) });
    })
    .post(
      "/inboxes",
      memberAtLeast(MemberRole.ADMIN),
      validate("json", createInboxSchema),
      async (c) => {
        const workspaceId = c.req.param("id") ?? "";
        const userId = c.var.user.id;
        const body = c.req.valid("json");
        const mailbox = parseMailbox(body.address);
        if (!mailbox) {
          throw new HttpException(HttpStatusCode.BAD_REQUEST, {
            code: "email.invalid_address",
            message: "Enter a valid support email address",
          });
        }
        await assertAgentInWorkspace(workspaceId, body.agentId);

        const inboundToken = generateInboundToken();
        const created = await db
          .transaction(async (tx) => {
            const [row] = await tx
              .insert(emailChannel)
              .values({
                workspaceId,
                agentId: body.agentId,
                address: mailbox.address,
                inboundTokenHash: hashInboundToken(inboundToken),
                replyMode: body.replyMode,
                createdBy: userId,
              })
              .returning();
            if (!row) throw new Error("Failed to create email inbox");
            await recordAuditEvent(
              {
                workspaceId,
                actorType: "user",
                actorId: userId,
                action: "email.inbox_created",
                resourceType: "email_channel",
                resourceId: row.id,
                ...extractRequestAuditMeta(c),
                diff: {
                  agentId: row.agentId,
                  address: row.address,
                  replyMode: row.replyMode,
                },
              },
              tx,
            );
            return row;
          })
          .catch(rethrowConflict);

        return c.json(
          {
            inbox: serializeInbox(created),
            // Shown once: the inbound parse URL is
            // /api/channels/email/inbound/<inboundToken>.
            inboundToken,
          },
          201,
        );
      },
    )
    .patch(
      "/inboxes/:inboxId",
      memberAtLeast(MemberRole.ADMIN),
      validate("json", updateInboxSchema),
      async (c) => {
        const workspaceId = c.req.param("id") ?? "";
        const userId = c.var.user.id;
        const body = c.req.valid("json");
        if (body.agentId)
          await assertAgentInWorkspace(workspaceId, body.agentId);
        const updated = await db.transaction(async (tx) => {
          const [row] = await tx
            .update(emailChannel)
            .set(body)
            .where(
              and(
                eq(emailChannel.id, c.req.param("inboxId")),
                eq(emailChannel.workspaceId, workspaceId),
              ),
            )
            .returning();
          if (!row) throw notFound();
          await recordAuditEvent(
            {
              workspaceId,
              actorType: "user",
              actorId: userId,
              action: "email.inbox_updated",
              resourceType: "email_channel",
              resourceId: row.id,
              ...extractRequestAuditMeta(c),
              diff: body,
            },
            tx,
          );
          return row;
        });
        return c.json({ inbox: serializeInbox(updated) });
      },
    )
    .post(
      "/drafts/:messageId/approve",
      memberAtLeast(MemberRole.MEMBER),
      validate("json", approveDraftSchema),
      async (c) => {
        const workspaceId = c.req.param("id") ?? "";
        const userId = c.var.user.id;
        const body = c.req.valid("json");
        const sent = await sendEmailReply(
          {
            workspaceId,
            messageId: c.req.param("messageId"),
            content: body.content,
            approvedBy: userId,
          },
          { send: options.send },
        );
        await recordAuditEvent({
          workspaceId,
          actorType: "user",
          actorId: userId,
          action: "email.draft_approved",
          resourceType: "message",
          resourceId: sent.messageId,
          ...extractRequestAuditMeta(c),
          diff: { edited: body.content !== undefined },
        });
        return c.json({ sent: true, messageId: sent.messageId });
      },
    );
}

export const emailChannelRouter = createEmailChannelRouter();
