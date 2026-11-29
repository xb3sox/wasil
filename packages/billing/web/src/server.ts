import { strategy } from "./providers";

export type { BillingPaymentEvent, BillingTx } from "./providers/types";

export const {
  webhookHandler,
  checkout,
  getBillingPortal,
  provider,
  updateSubscription,
  recordUsage,
  getUsage,
} = strategy;
