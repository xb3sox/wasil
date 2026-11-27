import "server-only";
import type { PaymentsAdapter } from "./adapter";

/**
 * Inert sandbox adapter — the default. Preserves the pre-ISSUE-027
 * no-provider behavior exactly: subscribe never takes the live branch
 * (isCheckoutConfigured false → local activation / 503 in production),
 * the webhook route stays on its WEBHOOK_NOT_CONFIGURED 503. Checkout
 * methods are unreachable by construction (routes gate on the configured
 * flags first) and throw defensively if ever called directly.
 */
export const sandboxAdapter: PaymentsAdapter = {
  id: "sandbox",

  isCheckoutConfigured: () => false,
  isWebhookConfigured: () => false,
  isLiveMode: () => false,
  isPlanEnabled: () => false,

  async createCheckout() {
    throw new Error("[payments:sandbox] no provider configured — checkout is unreachable by construction");
  },

  async verifyAndParseWebhook() {
    // The webhook route 503s before reaching here (isWebhookConfigured is
    // false); defensive null keeps the fail-closed contract if ever called.
    return null;
  },

  async cancelAtPeriodEnd() {
    /* nothing to cancel — no-op by contract */
  },

  unconfiguredMessage:
    "الدفع المباشر غير مهيأة — اضبط PAYMENTS_PROVIDER ومفاتيح مزود المدفوعات (Stripe أو Moyasar)",
  planNotEnabledMessage: "الدفع المباشر غير مفعّل لهذه الخطة — لم يتم ربط سعرها لدى مزود المدفوعات بعد",
};
