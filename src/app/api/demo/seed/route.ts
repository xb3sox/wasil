import { handleApiError, jsonOk, HttpError } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/guard";
import { seedDemoIntoOrg } from "@/lib/server/demo";
import { API_ERROR_CODES } from "@/lib/types";

/** Loads a demo starter agent (with rich Arabic knowledge) into the current org. */
export async function POST() {
  try {
    // Demo endpoints are a sandbox/demo affordance, not a production surface —
    // in production they must 404 unless the operator explicitly opts in with
    // ALLOW_DEMO=true (dev keeps working: NODE_ENV=development here).
    if (process.env.NODE_ENV === "production" && process.env.ALLOW_DEMO !== "true") {
      throw new HttpError(API_ERROR_CODES.NOT_FOUND, "غير موجود", 404);
    }
    const ctx = await requireAuth("ADMIN");
    await seedDemoIntoOrg(ctx.orgId);
    return jsonOk({ ok: true });
  } catch (e) {
    return handleApiError(e);
  }
}
