import { Hono } from "hono";
import { createHash } from "node:crypto";
import * as z from "zod";

import { and, eq } from "@workspace/db";
import {
  auditEvent,
  chatwootMapping,
  webhookDelivery,
} from "@workspace/db/schema";
import { db } from "@workspace/db/server";
import { HttpStatusCode } from "@workspace/shared/constants";
import { logger } from "@workspace/shared/logger";
import { HttpException } from "@workspace/shared/utils";

import { env } from "../../env";
import { localize } from "../../middleware";
import { onError } from "../../utils/on-error";
import { createChatwootEscalationAdapter } from "./chatwoot-adapter";

const chatwootPayloadSchema = z.object({
  id: z.union([z.string(), z.number()]).transform(String),
  event: z.string().min(1),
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
  }),
  content: z.string().optional(),
  message_type: z.string().optional(),
});

export function createEscalationRouter(webhookSecret?: string) {
  const adapter = createChatwootEscalationAdapter({
    webhookSecret: webhookSecret ?? env.CHATWOOT_WEBHOOK_SECRET ?? "",
    liveSyncEnabled: false,
  });

  return new Hono()
    .use(localize)
    .onError(onError)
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
      const [inserted] = await db
        .insert(webhookDelivery)
        .values({
          workspaceId: mapping.workspaceId,
          provider: "chatwoot",
          deliveryId: data.id,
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
        return c.json({ deduplicated: true, deliveryId: data.id }, 200);
      }

      await db.insert(auditEvent).values({
        workspaceId: mapping.workspaceId,
        actorType: "webhook",
        action: "escalation.webhook_received",
        resourceType: "webhook_delivery",
        resourceId: inserted.id,
        diff: { deliveryId: data.id, event: data.event },
      });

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
