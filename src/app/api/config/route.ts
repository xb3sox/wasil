import { handleApiError, jsonOk } from "@/lib/server/http";
import { DEMO_MODE } from "@/lib/server/config";

/** Public runtime config for the client (single source of demo affordances). */
export async function GET() {
  try {
    return jsonOk({ demoMode: DEMO_MODE });
  } catch (e) {
    return handleApiError(e);
  }
}
