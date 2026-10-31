import { handleApiError, jsonOk } from "@/lib/server/http";
import { PLANS } from "@/lib/plans";
import { isSandboxBilling } from "@/lib/plans";

export async function GET() {
  try {
    const plans = Object.values(PLANS).map((p) => ({ id: p.id, priceSAR: p.priceSAR, sandbox: isSandboxBilling() }));
    return jsonOk({ plans, sandbox: isSandboxBilling() });
  } catch (e) {
    return handleApiError(e);
  }
}
