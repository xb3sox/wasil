import { handleApiError, jsonOk } from "@/lib/server/http";
import { destroySession } from "@/lib/server/auth";

export async function POST() {
  try {
    await destroySession();
    return jsonOk({ ok: true });
  } catch (e) {
    return handleApiError(e);
  }
}
