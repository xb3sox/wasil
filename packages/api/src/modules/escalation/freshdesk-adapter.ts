import * as z from "zod";

import {
  assertWorkspaceId,
  escalationHandoffInputSchema,
} from "../core/contracts";
import {
  buildHandoffTranscript,
  customerNote,
  helpdeskRequest,
  htmlToText,
  safeEqual,
  scopedVisitorId,
  sha256Hex,
  textToHtml,
  ticketSubject,
} from "./helpdesk-common";

import type { IEscalationProvider } from "../core/contracts";
import type {
  HelpdeskAdapterOptions,
  HelpdeskWebhookEvent,
} from "./helpdesk-common";

export interface FreshdeskConfig {
  /** `acme` for acme.freshdesk.com. */
  domain: string;
  apiKey: string;
  /**
   * Freshdesk automation webhooks are not signed: the rule sends this shared
   * secret in the `X-Wasil-Webhook-Secret` header instead.
   */
  webhookSecret?: string;
}

export const FRESHDESK_SECRET_HEADER = "x-wasil-webhook-secret";

const VENDOR = "Freshdesk";
// Freshdesk enums: status 2 = Open, priority 1 = Low, source 7 = Chat.
const STATUS_OPEN = 2;
const PRIORITY_LOW = 1;
const SOURCE_CHAT = 7;
const idSchema = z.union([z.string(), z.number()]).transform(String);
const objectSchema = z.object({ id: idSchema });

/**
 * Freshdesk handoff: a ticket from the visitor (by email, else by a
 * workspace-scoped unique external id) whose description is the transcript.
 * Follow-up visitor messages are private notes; agent replies and resolved
 * tickets come back through an automation-rule webhook.
 */
export function createFreshdeskEscalationAdapter(
  config: FreshdeskConfig,
  options: HelpdeskAdapterOptions = {},
): IEscalationProvider {
  const fetchFn = options.fetchImpl ?? fetch;
  const baseUrl = `https://${config.domain}.freshdesk.com/api/v2`;
  const headers = {
    authorization: `Basic ${Buffer.from(`${config.apiKey}:X`).toString("base64")}`,
  };
  const post = (action: string, path: string, body: unknown) =>
    helpdeskRequest(
      {
        fetchFn,
        vendor: VENDOR,
        action,
        url: `${baseUrl}${path}`,
        method: "POST",
        headers,
        body,
      },
      objectSchema,
    );

  return {
    kind: "helpdesk",
    checkAvailability: async (workspaceId) => {
      assertWorkspaceId(workspaceId);
      return { available: false, onlineAgents: 0 };
    },

    async createHandoff(input) {
      const parsed = escalationHandoffInputSchema.parse(input);
      assertWorkspaceId(parsed.workspaceId);
      const name =
        parsed.customer.name?.trim() ||
        parsed.customer.email ||
        "Website visitor";
      const requester = parsed.customer.email
        ? { email: parsed.customer.email, name }
        : { unique_external_id: scopedVisitorId(parsed), name };

      const ticket = await post("create ticket", "/tickets", {
        subject: ticketSubject(parsed),
        description: textToHtml(buildHandoffTranscript(parsed)),
        status: STATUS_OPEN,
        priority: PRIORITY_LOW,
        source: SOURCE_CHAT,
        tags: ["wasil_handoff"],
        ...requester,
      });

      return {
        externalConversationId: ticket.id,
        inboxId: "freshdesk",
        status: "queued",
        onlineAgents: 0,
        available: false,
      };
    },

    async sendMessage(workspaceId, ticketId, message, attachments) {
      assertWorkspaceId(workspaceId);
      await post("add note", `/tickets/${encodeURIComponent(ticketId)}/notes`, {
        body: textToHtml(customerNote(message, attachments)),
        private: true,
      });
    },

    // A shared secret, not a signature: compared in constant time.
    verifyWebhookSignature(signature) {
      if (!config.webhookSecret || !signature) return false;
      return safeEqual(config.webhookSecret, signature.trim());
    },
  };
}

const freshdeskPayloadSchema = z.object({
  event: z.enum(["reply", "status"]),
  ticket_id: idSchema,
  body: z.string().optional(),
  status: z.union([z.string(), z.number()]).transform(String).optional(),
});

const RESOLVED_STATUSES = new Set(["resolved", "closed", "4", "5"]);

/**
 * The JSON bodies the setup guide asks for in two Freshdesk automation
 * rules (Freshdesk wraps nothing, but a `freshdesk_webhook` key is accepted):
 * - `{"event":"reply","ticket_id":"{{ticket.id}}","body":"{{ticket.latest_public_comment}}"}`
 * - `{"event":"status","ticket_id":"{{ticket.id}}","status":"{{ticket.status}}"}`
 * Freshdesk sends no delivery id, so the raw body's hash deduplicates.
 */
export function parseFreshdeskWebhook(
  body: unknown,
  rawBody: string,
): HelpdeskWebhookEvent[] | null {
  const unwrapped =
    body && typeof body === "object" && "freshdesk_webhook" in body
      ? (body as { freshdesk_webhook: unknown }).freshdesk_webhook
      : body;
  const parsed = freshdeskPayloadSchema.safeParse(unwrapped);
  if (!parsed.success) return null;
  const data = parsed.data;
  const base = {
    deliveryId: `${data.ticket_id}:${sha256Hex(rawBody)}`,
    ticketId: data.ticket_id,
  };
  if (data.event === "reply") {
    const text = htmlToText(data.body ?? "");
    return text ? [{ ...base, type: "agent_reply", body: text }] : [];
  }
  return RESOLVED_STATUSES.has((data.status ?? "").trim().toLowerCase())
    ? [{ ...base, type: "resolved" }]
    : [];
}
