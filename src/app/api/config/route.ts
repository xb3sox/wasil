import { handleApiError, jsonOk } from "@/lib/server/http";
import { DEMO_MODE } from "@/lib/server/config";
import { emailChannelStatus } from "@/lib/server/email-channel";

/**
 * Public runtime config for the client (single source of demo affordances).
 * C4-a: `emailChannel` carries the EMAIL support channel's honest wiring
 * state as BOOLEANS ONLY (webhook secret set / outbound provider set) — the
 * channels card derives connected/setup/sandbox states from them. The secret
 * value itself never leaves the server.
 */
export async function GET() {
  try {
    return jsonOk({ demoMode: DEMO_MODE, emailChannel: emailChannelStatus() });
  } catch (e) {
    return handleApiError(e);
  }
}
