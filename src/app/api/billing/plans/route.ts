import { handleApiError, jsonOk } from "@/lib/server/http";
import { PLANS, isSandboxBilling, billingModeOf } from "@/lib/plans";
import { getPaymentsAdapter } from "@/lib/server/payments/adapter";

export async function GET() {
  try {
    // ISSUE-110 phase 3 — billing truth: one explicit mode per deployment.
    // `mode` is the contract; `sandbox` stays as a derived boolean for older
    // consumers (mode === "sandbox"). ISSUE-027: the live gate is now the
    // active payments provider (Stripe keys fully set · Moyasar secret +
    // webhook token), and `provider` names it for the UI.
    const adapter = getPaymentsAdapter();
    const mode = billingModeOf(adapter.isLiveMode(), isSandboxBilling());
    const plans = Object.values(PLANS).map((p) => ({ id: p.id, priceSAR: p.priceSAR }));
    return jsonOk({ plans, mode, sandbox: mode === "sandbox", provider: adapter.id });
  } catch (e) {
    return handleApiError(e);
  }
}
