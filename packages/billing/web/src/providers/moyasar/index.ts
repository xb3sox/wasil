import { HttpStatusCode } from "@workspace/shared/constants";
import { HttpException } from "@workspace/shared/utils";

import { BillingProvider } from "../types";
import { checkout, getBillingPortal } from "./checkout";
import { webhookHandler } from "./webhook";

import type { BillingProviderStrategy } from "../types";

export { addInterval } from "./payment";
export {
  classifyPayment,
  ledgerEventsFor,
  otherPaymentReason,
  transition,
} from "./lifecycle";
export { reconcileMoyasarPayments, RECONCILE_DEFAULTS } from "./reconcile";
export type { ReconcileOptions, ReconcileResult } from "./reconcile";

/**
 * Moyasar is a payment gateway, not a subscription system: checkout is one
 * hosted invoice per plan period, and the authenticated webhook (re-fetched
 * from Moyasar's API) is the only thing that activates a period.
 */
export const strategy = {
  webhookHandler,
  checkout,
  getBillingPortal,
  // Only flat variants are sold through Moyasar, so there are no seats to sync.
  updateSubscription: () => Promise.resolve(),
  recordUsage: () => Promise.resolve({ recorded: false }),
  getUsage: () =>
    Promise.reject(
      new HttpException(HttpStatusCode.BAD_REQUEST, {
        code: "billing:error.usageRetrieve",
      }),
    ),
  provider: BillingProvider.MOYASAR,
} satisfies BillingProviderStrategy;
