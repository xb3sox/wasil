import { Hono } from "hono";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import * as z from "zod";

import { and, eq } from "@workspace/db";
import {
  chatwootMapping,
  conversation,
  message,
  webhookDelivery,
} from "@workspace/db/schema";
import { db } from "@workspace/db/server";
import { sendRawEmail } from "@workspace/email/server";
import { HttpStatusCode } from "@workspace/shared/constants";
import { logger } from "@workspace/shared/logger";
import { HttpException } from "@workspace/shared/utils";

import { env } from "../../env";
import { localize } from "../../middleware";
import { onError } from "../../utils/on-error";
import { extractRequestAuditMeta, recordAuditEvent } from "../audit/service";
import { createChatwootEscalationAdapter } from "./chatwoot-adapter";
import { HandoffTransitionError, transitionConversation } from "./handoff";

const chatwootStatusSchema = z.enum(["open", "resolved", "pending", "snoozed"]);

const chatwootPayloadSchema = z.object({
  id: z.union([z.string(), z.number()]).transform(String),
  event: z.string().min(1),
  status: chatwootStatusSchema.optional(),
  private: z.boolean().optional(),
  account: z.object({
    id: z.union([z.string(), z.number()]).transform(String),
  }),
  inbox: z
    .object({
      id: z.union([z.string(), z.number()]).transform(String),
    })
    .optional(),
  conversation: z.object({
    id: z.union([z.string(), z.number()]).transform(String),
    status: chatwootStatusSchema.optional(),
  }),
  content: z.string().optional(),
  message_type: z.string().optional(),
});

function isSubscribedEmail(
  escalatedTo: string | null | undefined,
): escalatedTo is string {
  return Boolean(
    escalatedTo &&
    escalatedTo.includes("@") &&
    !escalatedTo.endsWith(":unsubscribed"),
  );
}

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function createUnsubscribeToken(
  conversationId: string,
  secret?: string,
): string {
  const key = secret || env.CHATWOOT_WEBHOOK_SECRET || env.BETTER_AUTH_SECRET;
  return createHmac("sha256", key)
    .update(`unsub:${conversationId}`)
    .digest("hex");
}

export function verifyUnsubscribeToken(
  conversationId: string,
  token: string | undefined,
  secret?: string,
): boolean {
  if (!token || !token.trim()) return false;
  const expectedHex = createUnsubscribeToken(conversationId, secret);
  const expectedBuf = Buffer.from(expectedHex, "utf8");
  const actualBuf = Buffer.from(token.trim(), "utf8");
  if (expectedBuf.length !== actualBuf.length) return false;
  return timingSafeEqual(expectedBuf, actualBuf);
}

async function handleUnsubscribe(
  conversationId: string,
  token: string | undefined,
  webhookSecret?: string,
): Promise<string> {
  const [conv] = await db
    .select()
    .from(conversation)
    .where(eq(conversation.id, conversationId))
    .limit(1);

  if (!conv) {
    throw new HttpException(HttpStatusCode.NOT_FOUND, {
      code: "error.not_found",
      message: "Conversation not found",
    });
  }

  if (!verifyUnsubscribeToken(conv.id, token, webhookSecret)) {
    throw new HttpException(HttpStatusCode.UNAUTHORIZED, {
      code: "escalation.invalid_unsubscribe_token",
      message: "Invalid or missing unsubscribe token",
    });
  }

  if (conv.escalatedTo && !conv.escalatedTo.endsWith(":unsubscribed")) {
    await db
      .update(conversation)
      .set({ escalatedTo: `${conv.escalatedTo}:unsubscribed` })
      .where(eq(conversation.id, conv.id));
  }

  return conv.id;
}

export function createEscalationRouter(webhookSecret?: string) {
  const activeWebhookSecret =
    webhookSecret ?? env.CHATWOOT_WEBHOOK_SECRET ?? "";

  const adapter = createChatwootEscalationAdapter({
    webhookSecret: activeWebhookSecret,
    liveSyncEnabled: true,
    baseUrl: env.CHATWOOT_BASE_URL,
    apiToken: env.CHATWOOT_API_TOKEN,
    accountId: env.CHATWOOT_ACCOUNT_ID,
    inboxId: env.CHATWOOT_INBOX_ID,
  });

  return new Hono()
    .use(localize)
    .onError(onError)
    .get("/unsubscribe/:conversationId", async (c) => {
      const conversationId = c.req.param("conversationId") ?? "";
      const token = c.req.query("token");
      await handleUnsubscribe(conversationId, token, webhookSecret);
      return c.html(
        "<!doctype html><html><body><p>You have been unsubscribed from conversation email updates.</p></body></html>",
        200,
      );
    })
    .post("/unsubscribe/:conversationId", async (c) => {
      const conversationId = c.req.param("conversationId") ?? "";
      const token = c.req.query("token");
      const convId = await handleUnsubscribe(
        conversationId,
        token,
        webhookSecret,
      );
      return c.json({ unsubscribed: true, conversationId: convId }, 200);
    })
    .post("/webhooks/chatwoot", async (c) => {
      const rawBody = await c.req.text();
      const signature = c.req.header("x-chatwoot-signature") ?? "";
      const timestamp = c.req.header("x-chatwoot-timestamp");

      if (!adapter.verifyWebhookSignature(signature, rawBody, timestamp)) {
        throw new HttpException(HttpStatusCode.UNAUTHORIZED, {
          code: "escalation.invalid_signature",
          message: "Invalid or expired Chatwoot webhook signature",
        });
      }

      let rawJson: unknown;
      try {
        rawJson = JSON.parse(rawBody);
      } catch {
        throw new HttpException(HttpStatusCode.UNPROCESSABLE_ENTITY, {
          code: "escalation.invalid_payload",
          message: "Malformed Chatwoot webhook JSON",
        });
      }

      const parsed = chatwootPayloadSchema.safeParse(rawJson);
      if (!parsed.success) {
        throw new HttpException(HttpStatusCode.UNPROCESSABLE_ENTITY, {
          code: "escalation.invalid_payload",
          message: "Invalid Chatwoot webhook payload",
        });
      }

      const data = parsed.data;
      const [mapping] = await db
        .select()
        .from(chatwootMapping)
        .where(
          and(
            eq(chatwootMapping.chatwootAccountId, data.account.id),
            eq(chatwootMapping.chatwootConversationId, data.conversation.id),
          ),
        )
        .limit(1);

      if (
        !mapping ||
        (data.inbox?.id && data.inbox.id !== mapping.chatwootInboxId)
      ) {
        return c.json({ ignored: true, reason: "unmapped_conversation" }, 202);
      }

      const payloadHash = createHash("sha256").update(rawBody).digest("hex");
      const effectiveDeliveryId =
        data.event === "conversation_status_changed"
          ? `status:${data.id}:${data.status ?? data.conversation.status ?? "unknown"}:${payloadHash.slice(0, 12)}`
          : data.id;

      const txResult = await db.transaction(async (tx) => {
        const [inserted] = await tx
          .insert(webhookDelivery)
          .values({
            workspaceId: mapping.workspaceId,
            provider: "chatwoot",
            deliveryId: effectiveDeliveryId,
            status: "processed",
            payloadHash,
          })
          .onConflictDoNothing({
            target: [
              webhookDelivery.workspaceId,
              webhookDelivery.provider,
              webhookDelivery.deliveryId,
            ],
          })
          .returning({ id: webhookDelivery.id });

        if (!inserted) {
          return { deduplicated: true as const };
        }

        // Lock order shared with the handoff state machine and the inbox:
        // the conversation row first, then the workspace audit-chain lock
        // (taken by recordAuditEvent). Auditing first left a deadlock window
        // against a staff transition that holds the row and then audits.
        await tx
          .select({ id: conversation.id })
          .from(conversation)
          .where(
            and(
              eq(conversation.id, mapping.conversationId),
              eq(conversation.workspaceId, mapping.workspaceId),
            ),
          )
          .for("update");

        await recordAuditEvent(
          {
            workspaceId: mapping.workspaceId,
            actorType: "webhook",
            action: "escalation.webhook_received",
            resourceType: "webhook_delivery",
            resourceId: inserted.id,
            ...extractRequestAuditMeta(c),
            diff: { deliveryId: effectiveDeliveryId, event: data.event },
          },
          tx,
        );

        let emailNotification: {
          convId: string;
          workspaceId: string;
          deliveryId: string;
          recipientEmail: string;
          messageContent: string;
        } | null = null;

        const trimmedContent = data.content?.trim();
        if (
          data.event === "message_created" &&
          data.message_type === "outgoing" &&
          !data.private &&
          trimmedContent
        ) {
          await tx.insert(message).values({
            conversationId: mapping.conversationId,
            senderType: "human",
            content: trimmedContent,
          });

          const [conv] = await tx
            .select({
              id: conversation.id,
              escalatedTo: conversation.escalatedTo,
            })
            .from(conversation)
            .where(eq(conversation.id, mapping.conversationId))
            .limit(1);

          if (conv && isSubscribedEmail(conv.escalatedTo)) {
            emailNotification = {
              convId: conv.id,
              workspaceId: mapping.workspaceId,
              deliveryId: effectiveDeliveryId,
              recipientEmail: conv.escalatedTo,
              messageContent: trimmedContent,
            };
          }
        }

        if (data.event === "conversation_status_changed") {
          const newChatwootStatus = data.status ?? data.conversation.status;
          const event =
            newChatwootStatus === "resolved"
              ? ("resume_ai" as const)
              : newChatwootStatus === "open"
                ? ("external_escalate" as const)
                : null;
          if (event) {
            try {
              await transitionConversation(
                {
                  workspaceId: mapping.workspaceId,
                  conversationId: mapping.conversationId,
                  event,
                  // Chatwoot may only hand back what Chatwoot owns, never a
                  // built-in waiting / human_handling session.
                  onlyFrom: event === "resume_ai" ? ["escalated"] : undefined,
                  actor: { type: "webhook" },
                  reason: `chatwoot:${newChatwootStatus}`,
                },
                tx,
              );
            } catch (error) {
              // Already in the target state (repeat delivery) or not a legal
              // move from here (e.g. resolved in-app): nothing to change.
              if (!(error instanceof HandoffTransitionError)) throw error;
            }
          }

          await recordAuditEvent(
            {
              workspaceId: mapping.workspaceId,
              actorType: "webhook",
              action: "escalation.status_changed",
              resourceType: "conversation",
              resourceId: mapping.conversationId,
              ...extractRequestAuditMeta(c),
              diff: {
                deliveryId: effectiveDeliveryId,
                chatwootStatus: newChatwootStatus ?? null,
                resumedAi: newChatwootStatus === "resolved",
              },
            },
            tx,
          );
        }

        return { deduplicated: false as const, emailNotification };
      });

      if (txResult.deduplicated) {
        return c.json({ deduplicated: true, deliveryId: data.id }, 200);
      }

      if (txResult.emailNotification) {
        const {
          convId,
          workspaceId,
          deliveryId,
          recipientEmail,
          messageContent,
        } = txResult.emailNotification;
        const baseUrl = (env.URL ?? "http://localhost:3000").replace(
          /\/+$/,
          "",
        );
        const unsubToken = createUnsubscribeToken(convId, webhookSecret);
        const unsubUrl = `${baseUrl}/api/escalation/unsubscribe/${encodeURIComponent(convId)}?token=${encodeURIComponent(unsubToken)}`;

        let smtpDelivered = true;
        try {
          await sendRawEmail({
            to: recipientEmail,
            subject: "New reply from support",
            html: `<p>Support team replied to your conversation:</p><blockquote>${escapeHtml(messageContent)}</blockquote><p><a href="${escapeHtml(unsubUrl)}">Unsubscribe from email updates</a></p>`,
            text: `Support team replied:\n\n${messageContent}\n\nUnsubscribe: ${unsubUrl}`,
          });
        } catch (error) {
          smtpDelivered = false;
          logger.warn(
            { error, conversationId: convId },
            "Email fallback SMTP delivery failed after webhook commit",
          );
        }

        await recordAuditEvent({
          workspaceId,
          actorType: "system",
          action: "escalation.email_fallback_sent",
          resourceType: "conversation",
          resourceId: convId,
          diff: {
            deliveryId,
            emailNotified: true,
            smtpDelivered,
          },
        });
      }

      logger.info(
        {
          action: "escalation.webhook_received",
          workspaceId: mapping.workspaceId,
          deliveryId: data.id,
        },
        "Chatwoot webhook recorded",
      );

      return c.json({ accepted: true, deliveryId: data.id }, 200);
    });
}

export const escalationRouter = createEscalationRouter();
