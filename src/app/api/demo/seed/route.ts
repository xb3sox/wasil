import { handleApiError, jsonOk, HttpError } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/guard";
import { seedDemoIntoOrg } from "@/lib/server/demo";
import { DEMO_MODE } from "@/lib/server/config";
import { API_ERROR_CODES } from "@/lib/types";

/** Loads a demo starter agent (with rich Arabic knowledge) into the current org. */
export async function POST() {
  try {
    // Demo endpoints are a sandbox/demo affordance, not a production surface.
    // Gated by DEMO_MODE (config: DEMO_MODE env, ON in dev, OFF in prod).
    if (!DEMO_MODE) {
      throw new HttpError(API_ERROR_CODES.NOT_FOUND, "غير موجود", 404);
    }
    const ctx = await requireAuth("ADMIN");
    await seedDemoIntoOrg(ctx.orgId);
    return jsonOk({ ok: true });
  } catch (e) {
    return handleApiError(e);
  }
}
