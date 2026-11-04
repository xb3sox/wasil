import { handleApiError, jsonOk } from "@/lib/server/http";
import { PLANS, isSandboxBilling } from "@/lib/plans";
import { isStripeConfigured } from "@/lib/server/config";

export async function GET() {
  try {
    // `sandbox` reflects the REAL billing mode: sandbox only while Stripe is
    // unconfigured (isSandboxBilling() stays the non-prod default), so the UI
    // can drop the "no charges" banner once live checkout is enabled.
    const sandbox = !isStripeConfigured() && isSandboxBilling();
    const plans = Object.values(PLANS).map((p) => ({ id: p.id, priceSAR: p.priceSAR, sandbox }));
    return jsonOk({ plans, sandbox });
  } catch (e) {
    return handleApiError(e);
  }
}
