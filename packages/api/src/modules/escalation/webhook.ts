import { Hono } from "hono";
import { createHash } from "node:crypto";
import * as z from "zod";

import { and, eq } from "@workspace/db";
import { chatwootMapping, webhookDelivery } from "@workspace/db/schema";
import { db } from "@workspace/db/server";
import { HttpStatusCode } from "@workspace/shared/constants";
import { logger } from "@workspace/shared/logger";
import { HttpException } from "@workspace/shared/utils";

import { localize } from "../../middleware";
import { onError } from "../../utils/on-error";
import { ChatwootEscalationAdapter } from "./chatwoot-adapter";

const chatwootPayloadSchema = z.object({
  id: z.union([z.string(), z.number()]).transform(String),
  event: z.string().min(1),
  account: z.object({
    id: z.union([z.string(), z.number()]).transform(String),
  }),
  conversation: z.object({
    id: z.union([z.string(), z.number()]).transform(String),
  }),
  content: z.string().optional(),
  message_type: z.string().optional(),
});

export function createEscalationRouter(webhookSecret?: string) {
  const adapter = new ChatwootEscalationAdapter({
    webhookSecret: webhookSecret ?? process.env.CHATWOOT_WEBHOOK_SECRET ?? "",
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

      const parsed = chatwootPayloadSchema.safeParse(JSON.parse(rawBody));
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

      if (!mapping) {
        return c.json({ ignored: true, reason: "unmapped_conversation" }, 202);
      }

      const [existingDelivery] = await db
        .select({ id: webhookDelivery.id })
        .from(webhookDelivery)
        .where(
          and(
            eq(webhookDelivery.provider, "chatwoot"),
            eq(webhookDelivery.deliveryId, data.id),
          ),
        )
        .limit(1);

      if (existingDelivery) {
        return c.json({ deduplicated: true, deliveryId: data.id }, 200);
      }

      const payloadHash = createHash("sha256").update(rawBody).digest("hex");
      await db.insert(webhookDelivery).values({
        workspaceId: mapping.workspaceId,
        provider: "chatwoot",
        deliveryId: data.id,
        status: "processed",
        payloadHash,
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
