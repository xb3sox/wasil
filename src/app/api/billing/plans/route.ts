import { handleApiError, jsonOk } from "@/lib/server/http";
import { PLANS, isSandboxBilling, billingModeOf } from "@/lib/plans";
import { isStripeConfigured } from "@/lib/server/config";

export async function GET() {
  try {
    // ISSUE-110 phase 3 — billing truth: one explicit mode per deployment.
    // `mode` is the contract; `sandbox` stays as a derived boolean for older
    // consumers (mode === "sandbox").
    const mode = billingModeOf(isStripeConfigured(), isSandboxBilling());
    const plans = Object.values(PLANS).map((p) => ({ id: p.id, priceSAR: p.priceSAR }));
    return jsonOk({ plans, mode, sandbox: mode === "sandbox" });
  } catch (e) {
    return handleApiError(e);
  }
}
