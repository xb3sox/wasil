import { createHmac, timingSafeEqual } from "node:crypto";
import * as z from "zod";

import { logger } from "@workspace/shared/logger";

import {
  assertWorkspaceId,
  escalationHandoffInputSchema,
} from "../core/contracts";

import type {
  EscalationAttachment,
  EscalationAvailability,
  EscalationHandoffInput,
  EscalationHandoffOutput,
  IEscalationProvider,
} from "../core/contracts";

const MAX_WEBHOOK_SKEW_SECONDS = 300; // 5 minutes replay guard
const STRICT_EPOCH_REGEX = /^\d{1,12}$/;
const CHATWOOT_TIMEOUT_MS = 5000;

const chatwootAgentsResponseSchema = z.array(
  z.object({
    availability_status: z.string().optional(),
  }),
);

const chatwootContactSearchSchema = z.object({
  payload: z.array(
    z.object({
      id: z.union([z.string(), z.number()]).transform(String),
      email: z.string().nullable().optional(),
      identifier: z.string().nullable().optional(),
    }),
  ),
});

const chatwootContactCreateSchema = z.object({
  payload: z.object({
    contact: z.object({
      id: z.union([z.string(), z.number()]).transform(String),
    }),
  }),
});

const chatwootConversationCreateSchema = z.object({
  id: z.union([z.string(), z.number()]).transform(String),
});

export interface ChatwootAdapterOptions {
  webhookSecret?: string;
  liveSyncEnabled?: boolean;
  availableAgents?: number;
  baseUrl?: string;
  apiToken?: string;
  accountId?: string;
  inboxId?: string;
  fetchImpl?: typeof fetch;
}

async function sendChatwootMessageWithAttachments(input: {
  fetchFn: typeof fetch;
  baseUrl: string;
  accountId: string;
  apiToken: string;
  externalConversationId: string;
  content: string;
  attachments: EscalationAttachment[];
}): Promise<Response> {
  const endpoint = `${input.baseUrl}/api/v1/accounts/${input.accountId}/conversations/${input.externalConversationId}/messages`;
  const withBuffers = input.attachments.filter((att) =>
    Buffer.isBuffer(att.buffer),
  );

  if (withBuffers.length === 0) {
    const attachmentLinks = input.attachments
      .map((att) =>
        att.downloadUrl ? `${att.filename}: ${att.downloadUrl}` : att.filename,
      )
      .join("\n");
    return input.fetchFn(endpoint, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        api_access_token: input.apiToken,
      },
      body: JSON.stringify({
        content: `${input.content}\n\nAttachments:\n${attachmentLinks}`,
        message_type: "incoming",
      }),
      signal: AbortSignal.timeout(CHATWOOT_TIMEOUT_MS),
    });
  }

  const missingBuffers = input.attachments.filter(
    (att) => !Buffer.isBuffer(att.buffer),
  );
  const fallbackLinks =
    missingBuffers.length > 0
      ? `\n\nAttachments:\n${missingBuffers
          .map((att) =>
            att.downloadUrl
              ? `${att.filename}: ${att.downloadUrl}`
              : att.filename,
          )
          .join("\n")}`
      : "";

  const formData = new FormData();
  formData.append("content", `${input.content}${fallbackLinks}`);
  formData.append("message_type", "incoming");
  for (const att of withBuffers) {
    if (!att.buffer) continue;
    formData.append(
      "attachments[]",
      new Blob([new Uint8Array(att.buffer)], { type: att.mimeType }),
      att.filename,
    );
  }

  return input.fetchFn(endpoint, {
    method: "POST",
    headers: {
      api_access_token: input.apiToken,
    },
    body: formData,
    signal: AbortSignal.timeout(CHATWOOT_TIMEOUT_MS),
  });
}

export function createChatwootEscalationAdapter(
  options: ChatwootAdapterOptions = {},
): IEscalationProvider {
  const fetchFn = options.fetchImpl ?? fetch;
  const webhookSecret = options.webhookSecret ?? "";
  const liveSyncEnabled = options.liveSyncEnabled ?? true;
  const cleanBaseUrl = options.baseUrl?.replace(/\/+$/, "");
  const remoteConfig =
    cleanBaseUrl && options.apiToken && options.accountId && options.inboxId
      ? {
          baseUrl: cleanBaseUrl,
          apiToken: options.apiToken,
          accountId: options.accountId,
          inboxId: options.inboxId,
        }
      : null;
  const inboxId = remoteConfig?.inboxId ?? options.inboxId ?? "inbox_default";

  const checkAvailability = async (
    workspaceId: string,
  ): Promise<EscalationAvailability> => {
    assertWorkspaceId(workspaceId);

    if (options.availableAgents !== undefined) {
      return {
        available: options.availableAgents > 0,
        onlineAgents: options.availableAgents,
      };
    }

    if (!remoteConfig) {
      return { available: false, onlineAgents: 0 };
    }

    try {
      const res = await fetchFn(
        `${remoteConfig.baseUrl}/api/v1/accounts/${remoteConfig.accountId}/agents`,
        {
          headers: { api_access_token: remoteConfig.apiToken },
          signal: AbortSignal.timeout(CHATWOOT_TIMEOUT_MS),
        },
      );
      if (!res.ok) {
        return { available: false, onlineAgents: 0 };
      }
      const parsed = chatwootAgentsResponseSchema.safeParse(await res.json());
      if (!parsed.success) {
        return { available: false, onlineAgents: 0 };
      }
      const onlineAgents = parsed.data.filter(
        (a) => a.availability_status === "online",
      ).length;
      return {
        available: onlineAgents > 0,
        onlineAgents,
      };
    } catch {
      return { available: false, onlineAgents: 0 };
    }
  };

  return {
    checkAvailability,

    async createHandoff(
      input: EscalationHandoffInput,
    ): Promise<EscalationHandoffOutput> {
      const parsed = escalationHandoffInputSchema.parse(input);
      assertWorkspaceId(parsed.workspaceId);

      if (!liveSyncEnabled) {
        throw new Error(
          "Live Chatwoot escalation sync is disabled pending Phase 2 human approval",
        );
      }

      const availability = await checkAvailability(parsed.workspaceId);

      if (remoteConfig) {
        const scopedIdentifier = `${parsed.workspaceId}:${parsed.customer.visitorId}`;
        let contactId: string | undefined;

        if (parsed.customer.email) {
          const query = encodeURIComponent(parsed.customer.email);
          const searchRes = await fetchFn(
            `${remoteConfig.baseUrl}/api/v1/accounts/${remoteConfig.accountId}/contacts/search?q=${query}`,
            {
              headers: { api_access_token: remoteConfig.apiToken },
              signal: AbortSignal.timeout(CHATWOOT_TIMEOUT_MS),
            },
          );
          if (searchRes.ok) {
            const searched = chatwootContactSearchSchema.safeParse(
              await searchRes.json(),
            );
            if (searched.success) {
              const targetEmail = parsed.customer.email.toLowerCase();
              const exact = searched.data.payload.find(
                (c) =>
                  c.email?.toLowerCase() === targetEmail ||
                  c.identifier === scopedIdentifier,
              );
              contactId = exact?.id;
            }
          }
        }

        if (!contactId) {
          const createContactRes = await fetchFn(
            `${remoteConfig.baseUrl}/api/v1/accounts/${remoteConfig.accountId}/contacts`,
            {
              method: "POST",
              headers: {
                "content-type": "application/json",
                api_access_token: remoteConfig.apiToken,
              },
              body: JSON.stringify({
                inbox_id:
                  Number.parseInt(remoteConfig.inboxId, 10) ||
                  remoteConfig.inboxId,
                name: parsed.customer.name ?? parsed.customer.visitorId,
                email: parsed.customer.email,
                identifier: scopedIdentifier,
              }),
              signal: AbortSignal.timeout(CHATWOOT_TIMEOUT_MS),
            },
          );
          if (!createContactRes.ok) {
            throw new Error(
              `Failed to create Chatwoot contact (${createContactRes.status})`,
            );
          }
          const created = chatwootContactCreateSchema.parse(
            await createContactRes.json(),
          );
          contactId = created.payload.contact.id;
        }

        const convRes = await fetchFn(
          `${remoteConfig.baseUrl}/api/v1/accounts/${remoteConfig.accountId}/conversations`,
          {
            method: "POST",
            headers: {
              "content-type": "application/json",
              api_access_token: remoteConfig.apiToken,
            },
            body: JSON.stringify({
              inbox_id:
                Number.parseInt(remoteConfig.inboxId, 10) ||
                remoteConfig.inboxId,
              contact_id: Number.parseInt(contactId, 10) || contactId,
              status: "open",
            }),
            signal: AbortSignal.timeout(CHATWOOT_TIMEOUT_MS),
          },
        );
        if (!convRes.ok) {
          throw new Error(
            `Failed to create Chatwoot conversation (${convRes.status})`,
          );
        }
        const cwConv = chatwootConversationCreateSchema.parse(
          await convRes.json(),
        );

        if (parsed.recentMessages.length > 0) {
          const transcript = parsed.recentMessages
            .map((m) => `[${m.role}] ${m.content}`)
            .join("\n");
          const noteRes = await fetchFn(
            `${remoteConfig.baseUrl}/api/v1/accounts/${remoteConfig.accountId}/conversations/${cwConv.id}/messages`,
            {
              method: "POST",
              headers: {
                "content-type": "application/json",
                api_access_token: remoteConfig.apiToken,
              },
              body: JSON.stringify({
                content: `Escalation reason: ${parsed.reason}\n\nRecent conversation:\n${transcript}`,
                message_type: "outgoing",
                private: true,
              }),
              signal: AbortSignal.timeout(CHATWOOT_TIMEOUT_MS),
            },
          );
          if (!noteRes.ok) {
            logger.warn(
              { status: noteRes.status, conversationId: cwConv.id },
              "Failed to post private transcript note to Chatwoot",
            );
          }
        }

        if (parsed.attachments && parsed.attachments.length > 0) {
          const attRes = await sendChatwootMessageWithAttachments({
            fetchFn,
            baseUrl: remoteConfig.baseUrl,
            accountId: remoteConfig.accountId,
            apiToken: remoteConfig.apiToken,
            externalConversationId: cwConv.id,
            content: `Visitor image attachments (${parsed.attachments.length})`,
            attachments: parsed.attachments,
          });
          if (!attRes.ok) {
            throw new Error(
              `Failed to forward visitor attachments to Chatwoot (${attRes.status})`,
            );
          }
        }

        return {
          externalConversationId: cwConv.id,
          inboxId: remoteConfig.inboxId,
          status: availability.available ? "assigned" : "queued",
          onlineAgents: availability.onlineAgents,
          available: availability.available,
        };
      }

      return {
        externalConversationId: `cw_${parsed.conversationId}`,
        inboxId,
        status: availability.available ? "assigned" : "queued",
        onlineAgents: availability.onlineAgents,
        available: availability.available,
      };
    },

    async sendMessage(
      workspaceId: string,
      externalConversationId: string,
      messageText: string,
      attachments?: EscalationAttachment[],
    ): Promise<void> {
      assertWorkspaceId(workspaceId);
      if (!liveSyncEnabled) {
        throw new Error(
          "Live Chatwoot escalation sync is disabled pending Phase 2 human approval",
        );
      }

      if (remoteConfig) {
        if (attachments && attachments.length > 0) {
          const attRes = await sendChatwootMessageWithAttachments({
            fetchFn,
            baseUrl: remoteConfig.baseUrl,
            accountId: remoteConfig.accountId,
            apiToken: remoteConfig.apiToken,
            externalConversationId,
            content: messageText,
            attachments,
          });
          if (!attRes.ok) {
            throw new Error(
              `Failed to send Chatwoot message with attachments (${attRes.status})`,
            );
          }
          return;
        }

        const res = await fetchFn(
          `${remoteConfig.baseUrl}/api/v1/accounts/${remoteConfig.accountId}/conversations/${externalConversationId}/messages`,
          {
            method: "POST",
            headers: {
              "content-type": "application/json",
              api_access_token: remoteConfig.apiToken,
            },
            body: JSON.stringify({
              content: messageText,
              message_type: "incoming",
            }),
            signal: AbortSignal.timeout(CHATWOOT_TIMEOUT_MS),
          },
        );
        if (!res.ok) {
          throw new Error(`Failed to send Chatwoot message (${res.status})`);
        }
      }
    },

    verifyWebhookSignature(
      signature: string,
      payload: string,
      timestampHeader?: string,
    ): boolean {
      if (!webhookSecret || !signature || !timestampHeader) {
        return false;
      }

      const normalizedTimestamp = timestampHeader.trim();
      if (!STRICT_EPOCH_REGEX.test(normalizedTimestamp)) {
        return false;
      }

      const ts = Number.parseInt(normalizedTimestamp, 10);
      const nowSec = Math.floor(Date.now() / 1000);
      if (
        !Number.isFinite(ts) ||
        Math.abs(nowSec - ts) > MAX_WEBHOOK_SKEW_SECONDS
      ) {
        return false;
      }

      // Chatwoot HMAC signs raw body payload; replay window + webhookDelivery deduplication enforce freshness.
      const expectedHex = createHmac("sha256", webhookSecret)
        .update(payload)
        .digest("hex");
      const normalizedSig = signature.replace(/^sha256=/i, "");

      const expectedBuf = Buffer.from(expectedHex, "utf8");
      const actualBuf = Buffer.from(normalizedSig, "utf8");
      if (expectedBuf.length !== actualBuf.length) return false;

      return timingSafeEqual(expectedBuf, actualBuf);
    },
  };
}
