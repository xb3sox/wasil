import { createHash, timingSafeEqual } from "node:crypto";
import * as z from "zod";

import { HttpStatusCode } from "@workspace/shared/constants";
import { logger } from "@workspace/shared/logger";
import { HttpException } from "@workspace/shared/utils";

import { env } from "./env";
import { processPayment } from "./payment";

import type { WebhookCallbacks } from "../types";

/** https://docs.moyasar.com/api/other/webhooks/webhook-reference */
const PAYMENT_EVENTS = new Set([
  "payment_paid",
  "payment_failed",
  "payment_refunded",
  "payment_voided",
]);

/**
 * Moyasar sends no events to an unverified dashboard webhook until the
 * operator enters the 6-digit `data.verification_code` it delivers here
 * (https://docs.moyasar.com/guides/dashboard/setting-up-webhooks). The docs do
 * not say whether this event carries `secret_token`, so nothing else happens
 * and it grants nothing; the code itself is only logged while
 * `MOYASAR_LOG_WEBHOOK_VERIFICATION_CODE=true` (the setup window).
 */
const verificationSchema = z.object({
  type: z.literal("webhook_verification"),
  data: z.object({ verification_code: z.string().regex(/^\d{6}$/) }),
});

const webhookSchema = z.object({
  id: z.string().min(1),
  type: z.string().min(1),
  secret_token: z.string(),
  data: z.object({ id: z.string().min(1) }).loose(),
});

const digest = (value: string) => createHash("sha256").update(value).digest();

/** Constant-time, also over length (both sides hashed to 32 bytes). */
export const secretMatches = (received: string, expected: string) =>
  timingSafeEqual(digest(received), digest(expected));

const ok = () =>
  new Response(JSON.stringify({ received: true }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });

export const webhookHandler = async (
  req: Request,
  callbacks?: WebhookCallbacks,
): Promise<Response> => {
  const secret = env.MOYASAR_WEBHOOK_SECRET;
  if (!secret || !env.MOYASAR_SECRET_KEY) {
    throw new HttpException(HttpStatusCode.SERVICE_UNAVAILABLE, {
      code: "billing:error.webhook.signatureNotFound",
    });
  }

  let body: unknown;
  try {
    body = JSON.parse(await req.text());
  } catch {
    throw new HttpException(HttpStatusCode.BAD_REQUEST, {
      code: "billing:error.webhook.dataInvalid",
    });
  }

  const verification = verificationSchema.safeParse(body);
  if (verification.success) {
    // The code is credential-like: logged only during the setup window.
    if (env.MOYASAR_LOG_WEBHOOK_VERIFICATION_CODE === "true") {
      logger.info(
        `[moyasar] webhook verification code: ${verification.data.data.verification_code}`,
      );
    } else {
      logger.info(
        "[moyasar] webhook verification request received (set MOYASAR_LOG_WEBHOOK_VERIFICATION_CODE=true to log the code)",
      );
    }
    return ok();
  }

  // Moyasar authenticates a webhook with the endpoint's `secret_token` in the
  // body (no signature header). Checked before anything else is read.
  const token =
    typeof body === "object" && body !== null && "secret_token" in body
      ? body.secret_token
      : undefined;
  if (typeof token !== "string" || !secretMatches(token, secret)) {
    throw new HttpException(HttpStatusCode.UNAUTHORIZED, {
      code: "billing:error.webhook.signatureInvalid",
    });
  }

  const parsed = webhookSchema.safeParse(body);
  if (!parsed.success) {
    throw new HttpException(HttpStatusCode.BAD_REQUEST, {
      code: "billing:error.webhook.dataInvalid",
    });
  }

  const event = parsed.data;
  logger.info(`[moyasar] webhook ${event.id}: ${event.type}`);

  if (PAYMENT_EVENTS.has(event.type)) {
    await processPayment(event.data.id, {
      onPaymentEvent: callbacks?.onPaymentEvent,
      source: "webhook",
    });
  }

  return ok();
};
