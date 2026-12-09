import { createHash, createHmac, timingSafeEqual } from "node:crypto";

import type { EscalationHandoffInput } from "../core/contracts";
import type * as z from "zod";

/** Shared plumbing of the Zendesk, HubSpot and Freshdesk adapters (#524). */

export const HELPDESK_TIMEOUT_MS = 10_000;
/** Replay window for timestamped webhook signatures. */
export const HELPDESK_WEBHOOK_MAX_SKEW_MS = 5 * 60_000;

export interface HelpdeskAdapterOptions {
  /** Injected in tests: a fake HTTP client, never a vendor call. */
  fetchImpl?: typeof fetch;
  /** Clock for signature replay checks (ms since epoch). */
  now?: () => number;
}

/**
 * A helpdesk webhook delivery reduced to what Wasil acts on. Everything else
 * (customer comments, private notes, other event types) is dropped by the
 * provider's parser.
 */
export type HelpdeskWebhookEvent =
  | {
      deliveryId: string;
      ticketId: string;
      type: "agent_reply";
      body: string;
    }
  | {
      deliveryId: string;
      ticketId: string;
      type: "resolved" | "reopened";
    };

interface HelpdeskRequest {
  fetchFn: typeof fetch;
  vendor: string;
  action: string;
  url: string;
  method: "GET" | "POST" | "PUT";
  headers: Record<string, string>;
  body?: unknown;
}

/**
 * One JSON call to a helpdesk API. Redirects are refused, so a token never
 * follows a response to another host. Throws on a non-2xx answer with the
 * status only (vendor bodies can echo request data).
 */
export async function helpdeskRequest<T>(
  input: HelpdeskRequest,
  schema: z.ZodType<T>,
): Promise<T> {
  const res = await input.fetchFn(input.url, {
    method: input.method,
    headers: {
      accept: "application/json",
      ...(input.body === undefined
        ? {}
        : { "content-type": "application/json" }),
      ...input.headers,
    },
    body: input.body === undefined ? undefined : JSON.stringify(input.body),
    redirect: "error",
    signal: AbortSignal.timeout(HELPDESK_TIMEOUT_MS),
  });
  if (!res.ok) {
    throw new Error(`${input.vendor}: ${input.action} failed (${res.status})`);
  }
  return schema.parse(await res.json());
}

/** Constant-time string comparison that does not leak the length. */
export function safeEqual(expected: string, actual: string): boolean {
  const a = createHash("sha256").update(expected, "utf8").digest();
  const b = createHash("sha256").update(actual, "utf8").digest();
  return timingSafeEqual(a, b);
}

export function hmacBase64(secret: string, payload: string): string {
  return createHmac("sha256", secret).update(payload, "utf8").digest("base64");
}

export function sha256Hex(payload: string): string {
  return createHash("sha256").update(payload, "utf8").digest("hex");
}

/** True when `timestampMs` is within the replay window of `nowMs`. */
export function isFreshTimestamp(timestampMs: number, nowMs: number): boolean {
  return (
    Number.isFinite(timestampMs) &&
    Math.abs(nowMs - timestampMs) <= HELPDESK_WEBHOOK_MAX_SKEW_MS
  );
}

/** The visitor's id in a helpdesk, scoped so workspaces never share one. */
export function scopedVisitorId(input: EscalationHandoffInput): string {
  return `${input.workspaceId}:${input.customer.visitorId}`;
}

const REASON_TEXT: Record<EscalationHandoffInput["reason"], string> = {
  user_request: "The customer asked for a person.",
  frustration_detected: "The customer seemed frustrated.",
  unsupported_query: "The AI assistant could not answer.",
};

const ROLE_TEXT: Record<string, string> = {
  visitor: "Customer",
  agent: "AI assistant",
  human: "Teammate",
};

const MAX_MESSAGE_CHARS = 4000;

export function ticketSubject(input: EscalationHandoffInput): string {
  const who =
    input.customer.name?.trim() || input.customer.email || "a website visitor";
  return `Chat handoff from ${who}`.slice(0, 150);
}

/**
 * The plain-text body of a handoff ticket: why the AI handed off, who the
 * customer is, the conversation so far and links to the visitor's files.
 */
export function buildHandoffTranscript(input: EscalationHandoffInput): string {
  const contact = [
    input.customer.name?.trim(),
    input.customer.email ? `<${input.customer.email}>` : undefined,
    `(visitor ${input.customer.visitorId})`,
  ]
    .filter(Boolean)
    .join(" ");
  const lines = [
    "Handed off by the AI assistant.",
    `Reason: ${REASON_TEXT[input.reason]}`,
    `Customer: ${contact}`,
    `Conversation: ${input.conversationId}`,
    "",
    "Transcript:",
    ...input.recentMessages.map((m) => {
      const text =
        m.content.length > MAX_MESSAGE_CHARS
          ? `${m.content.slice(0, MAX_MESSAGE_CHARS)}…`
          : m.content;
      return `[${m.timestamp.toISOString()}] ${ROLE_TEXT[m.role] ?? m.role}: ${text}`;
    }),
  ];
  if (input.recentMessages.length === 0) lines.push("(no messages)");
  if (input.attachments && input.attachments.length > 0) {
    lines.push("", "Attachments:");
    for (const att of input.attachments) {
      lines.push(
        att.downloadUrl ? `${att.filename}: ${att.downloadUrl}` : att.filename,
      );
    }
  }
  return lines.join("\n");
}

/** A follow-up visitor message, as an internal note on the ticket. */
export function customerNote(
  message: string,
  attachments?: ReadonlyArray<{ filename: string; downloadUrl?: string }>,
): string {
  const links = (attachments ?? []).map((att) =>
    att.downloadUrl ? `${att.filename}: ${att.downloadUrl}` : att.filename,
  );
  return [
    "Customer wrote (via the AI assistant chat):",
    message,
    ...(links.length > 0 ? ["", "Attachments:", ...links] : []),
  ].join("\n");
}

export function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/** Plain text as HTML for APIs that only take HTML bodies. */
export function textToHtml(text: string): string {
  return escapeHtml(text).replaceAll("\n", "<br>");
}

const ENTITIES: Record<string, string> = {
  "&nbsp;": " ",
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#39;": "'",
};

/** Best-effort plain text from a helpdesk's HTML reply. */
export function htmlToText(html: string): string {
  return html
    .replace(/<\s*br\s*\/?>/gi, "\n")
    .replace(/<\/\s*(p|div|li|h[1-6])\s*>/gi, "\n")
    .replace(/<[^>]*>/g, "")
    .replace(/&(nbsp|amp|lt|gt|quot|#39);/g, (entity) => ENTITIES[entity] ?? "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
