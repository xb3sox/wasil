import "server-only";
import { z } from "zod";

/**
 * ISSUE-126 (D38) — job queue type contracts.
 *
 * A job's `payload` is JSON validated by ITS handler at execution time. A
 * payload that fails validation is a PERMANENT failure (retries cannot fix a
 * malformed payload) — the worker dead-letters immediately instead of
 * burning the backoff schedule.
 */

export const JOB_TYPES = ["chat.turn", "conversation.summary"] as const;
export type JobType = (typeof JOB_TYPES)[number];

/**
 * Thrown by handlers for failures that retries cannot fix: malformed
 * payloads, missing prerequisite rows, unknown job types. The worker
 * dead-letters on it without scheduling a retry.
 */
export class PermanentJobError extends Error {}

/** WhatsApp/EMAIL AI-turn drain (webhooks/{whatsapp,email}/route.ts enqueue; D38).
 * `waMessageId` is the generic provider-message idempotency anchor (the engine's
 * find-or-create key) — the EMAIL webhook passes the canonical bracket-stripped
 * RFC-5322 Message-ID there. */
export const chatTurnPayloadSchema = z.object({
  orgId: z.string().min(1),
  agentId: z.string().min(1),
  conversationId: z.string().min(1),
  channel: z.enum(["WHATSAPP", "EMAIL"]),
  message: z.string().min(1),
  contactId: z.string().nullable(),
  visitorId: z.null(),
  waMessageId: z.string().min(1),
});

/** Handoff summary after staff takeover (takeover/route.ts enqueues in-tx). */
export const conversationSummaryPayloadSchema = z.object({
  orgId: z.string().min(1),
  conversationId: z.string().min(1),
});
