import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST as simulatePOST } from "@/app/api/channels/whatsapp/simulate/route";
import { authHeaders, buildRequest, callRoute, seedMembership, seedOrg, seedSessionFor, seedUser, uniqueIp } from "./helpers";

/**
 * ISSUE-030 — simulate-vs-live gate. "Live WhatsApp" is defined in exactly
 * ONE place (config.ts `isWhatsAppLiveConfigured` — the same
 * WHATSAPP_APP_SECRET slot the webhook verifies against). The simulator is a
 * NON-PRODUCTION surface: with live credentials configured it must refuse
 * with a loud 403 BEFORE touching quota, rate limits, or the chat pipeline —
 * a spoofed inbound may never enter a live pipeline. Pinned both ways.
 */

// The suite env pins WHATSAPP_APP_SECRET (HMAC gate configured for the
// webhook suites), so the REAL helper reads true here — mock it with a
// controllable flag to exercise both directions deterministically.
const liveState = { value: false };
vi.mock("@/lib/server/config", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/server/config")>();
  return { ...actual, isWhatsAppLiveConfigured: () => liveState.value };
});

async function admin() {
  const org = await seedOrg();
  const user = await seedUser();
  await seedMembership(user.id, org.id, "ADMIN");
  return { org, token: await seedSessionFor(user.id) };
}

function simRequest(from = "+966500000000") {
  return buildRequest("/api/channels/whatsapp/simulate", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ from, text: "مرحبًا" }),
  });
}

describe("POST /api/channels/whatsapp/simulate — live-credentials gate", () => {
  beforeEach(() => {
    liveState.value = false;
  });

  it("refuses with 403 when live credentials are configured (pipeline untouched)", async () => {
    liveState.value = true;
    const { org, token } = await admin();
    const res = await callRoute(simulatePOST, simRequest(), {
      scopeHeaders: authHeaders(token, org.id, uniqueIp()),
    });
    expect(res.status).toBe(403);
    // No channel, no contact, no conversation — the gate fired before any of it.
    expect(await (await import("@/lib/db")).db.contact.count({ where: { orgId: org.id } })).toBe(0);
  });

  it("passes the gate when no live credentials are configured (fails later at the channel check)", async () => {
    const { org, token } = await admin();
    const res = await callRoute(simulatePOST, simRequest(), {
      scopeHeaders: authHeaders(token, org.id, uniqueIp()),
    });
    // Gate open → the route proceeds to "connect a WhatsApp channel first".
    expect(res.status).toBe(404);
  });
});
