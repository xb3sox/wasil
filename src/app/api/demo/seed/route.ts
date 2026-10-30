import { handleApiError, jsonOk } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/guard";
import { seedDemoIntoOrg } from "@/lib/server/demo";

/** Loads a demo starter agent (with rich Arabic knowledge) into the current org. */
export async function POST() {
  try {
    const ctx = await requireAuth("ADMIN");
    await seedDemoIntoOrg(ctx.orgId);
    return jsonOk({ ok: true });
  } catch (e) {
    return handleApiError(e);
  }
}
