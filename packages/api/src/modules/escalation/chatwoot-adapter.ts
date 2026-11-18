import { createHmac, timingSafeEqual } from "node:crypto";

import {
  assertWorkspaceId,
  escalationHandoffInputSchema,
} from "../core/contracts";

import type {
  EscalationHandoffInput,
  EscalationHandoffOutput,
  IEscalationProvider,
} from "../core/contracts";

const MAX_WEBHOOK_SKEW_SECONDS = 300; // 5 minutes replay guard
const STRICT_EPOCH_REGEX = /^\d{1,12}$/;

export function createChatwootEscalationAdapter(
  options: { webhookSecret?: string; liveSyncEnabled?: boolean } = {},
): IEscalationProvider {
  const webhookSecret = options.webhookSecret ?? "";
  const liveSyncEnabled = options.liveSyncEnabled ?? false;

  return {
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

      throw new Error("Live Chatwoot REST sync not configured");
    },

    async sendMessage(
      workspaceId: string,
      _externalConversationId: string,
      _message: string,
    ): Promise<void> {
      assertWorkspaceId(workspaceId);
      if (!liveSyncEnabled) {
        throw new Error(
          "Live Chatwoot escalation sync is disabled pending Phase 2 human approval",
        );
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
