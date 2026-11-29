/**
 * In-process WhatsApp provider for development, tests and sandbox
 * connections: records what would have been sent and returns a fake
 * provider message id. It can be told to fail the next sends. Never selected
 * in production (see `selectWhatsAppProvider`).
 */
import { generateId } from "@workspace/shared/utils";

import type {
  WhatsAppProvider,
  WhatsAppSendFailure,
  WhatsAppSendResult,
  WhatsAppTextSend,
} from "./provider";

/** A recorded send; the access token is deliberately not kept. */
export interface SimulatedWhatsAppSend {
  phoneNumberId: string;
  to: string;
  text: string;
  callbackData: string;
  providerMessageId: string;
  at: Date;
}

export interface WhatsAppSimulator extends WhatsAppProvider {
  readonly sent: SimulatedWhatsAppSend[];
  /** The next `times` sends return `failure` instead of succeeding. */
  failNext(failure: Omit<WhatsAppSendFailure, "ok">, times?: number): void;
  reset(): void;
}

const MAX_RECORDED_SENDS = 1000;

export function createSimulatorProvider(): WhatsAppSimulator {
  const sent: SimulatedWhatsAppSend[] = [];
  const failures: WhatsAppSendFailure[] = [];

  return {
    name: "simulator",
    sent,
    failNext(failure, times = 1) {
      for (let i = 0; i < times; i += 1)
        failures.push({ ok: false, ...failure });
    },
    reset() {
      sent.length = 0;
      failures.length = 0;
    },
    sendText(input: WhatsAppTextSend): Promise<WhatsAppSendResult> {
      const failure = failures.shift();
      if (failure) return Promise.resolve(failure);
      const providerMessageId = `wamid.sim.${generateId()}`;
      sent.push({
        phoneNumberId: input.phoneNumberId,
        to: input.to,
        text: input.text,
        callbackData: input.callbackData,
        providerMessageId,
        at: new Date(),
      });
      if (sent.length > MAX_RECORDED_SENDS) sent.shift();
      return Promise.resolve({ ok: true, providerMessageId });
    },
  };
}

/** Shared instance used for sandbox connections. */
export const whatsappSimulator = createSimulatorProvider();
