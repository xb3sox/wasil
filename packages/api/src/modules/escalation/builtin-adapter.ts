import { env } from "../../env";
import {
  assertWorkspaceId,
  escalationHandoffInputSchema,
} from "../core/contracts";
import { createChatwootEscalationAdapter } from "./chatwoot-adapter";

import type { IEscalationProvider } from "../core/contracts";

/**
 * Built-in handoff (default): staff answer from this app's inbox. Nothing
 * leaves the platform — the conversation and its messages already live in
 * Postgres, so the handoff only flips state (see `handoff.ts`) and notifies
 * the workspace. Live staff presence is not tracked, so a handoff is always
 * `queued` until someone takes it over.
 */
export function createBuiltinEscalationAdapter(): IEscalationProvider {
  return {
    kind: "builtin",
    checkAvailability: async (workspaceId) => {
      assertWorkspaceId(workspaceId);
      return { available: false, onlineAgents: 0 };
    },
    createHandoff: async (input) => {
      const parsed = escalationHandoffInputSchema.parse(input);
      assertWorkspaceId(parsed.workspaceId);
      return {
        externalConversationId: parsed.conversationId,
        inboxId: "builtin",
        status: "queued",
        onlineAgents: 0,
        available: false,
      };
    },
    // Visitor messages are stored on the conversation; staff read them there.
    sendMessage: async (workspaceId) => {
      assertWorkspaceId(workspaceId);
    },
    // The built-in inbox has no inbound webhook.
    verifyWebhookSignature: () => false,
  };
}

export function isChatwootConfigured(): boolean {
  return Boolean(
    env.CHATWOOT_BASE_URL &&
    env.CHATWOOT_API_TOKEN &&
    env.CHATWOOT_ACCOUNT_ID &&
    env.CHATWOOT_INBOX_ID,
  );
}

/**
 * Escalation provider selected by configuration: Chatwoot when it is fully
 * configured (unchanged behaviour for those deployments), otherwise built-in.
 */
export function createDefaultEscalationProvider(
  availableAgents?: number,
): IEscalationProvider {
  if (!isChatwootConfigured()) {
    return createBuiltinEscalationAdapter();
  }
  return createChatwootEscalationAdapter({
    liveSyncEnabled: true,
    availableAgents,
    baseUrl: env.CHATWOOT_BASE_URL,
    apiToken: env.CHATWOOT_API_TOKEN,
    accountId: env.CHATWOOT_ACCOUNT_ID,
    inboxId: env.CHATWOOT_INBOX_ID,
  });
}
