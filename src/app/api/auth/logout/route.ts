import { handleApiError, jsonOk, assertSameOrigin } from "@/lib/server/http";
import { destroySession } from "@/lib/server/auth";

export async function POST() {
  try {
    // Bodyless POST → no JSON content-type gate → CSRF-proof it explicitly
    // (same proof chain requireAuth/requireUser run for every other route):
    // a cross-site form/img request must not be able to log the victim out.
    await assertSameOrigin();
    await destroySession();
    return jsonOk({ ok: true });
  } catch (e) {
    return handleApiError(e);
  }
}
