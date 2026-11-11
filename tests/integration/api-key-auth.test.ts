import { describe, expect, it } from "vitest";
import { POST as v1MessagesPOST } from "@/app/api/v1/messages/route";
import { db } from "@/lib/db";
import { newApiKeySecret } from "@/lib/server/integrations";
import {
  buildRequest,
  callRoute,
  jsonOf,
  seedAgent,
  seedOrg,
  uniq,
} from "./helpers";

/**
 * Audit r2 (R2-E work order, P0): requireApiKey had ZERO pins — the machine
 * credential's revocation, scope enforcement and tenancy binding were all
 * unpinned. A regression here is cross-tenant abuse invisible to the suite.
 * Every case below exits BEFORE the engine (no LLM call): the only positive
 * path uses a PAUSED agent so the route 409s at its own gate.
 */

function keyReq(key: string | null, body: Record<string, unknown>) {
  return buildRequest("/api/v1/messages", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(key ? { authorization: `Bearer ${key}` } : {}),
    },
    body: JSON.stringify(body),
  });
}

async function seedKey(orgId: string, opts: { revoked?: boolean; scopes?: string[] } = {}) {
  const { raw, hash } = newApiKeySecret();
  await db.apiKey.create({
    data: {
      orgId,
      name: uniq("key"),
      keyHash: hash,
      prefix: raw.slice(0, 11),
      scopes: JSON.stringify(opts.scopes ?? ["messages:send"]),
      ...(opts.revoked ? { revokedAt: new Date() } : {}),
    },
  });
  return raw;
}

describe("POST /api/v1/messages — API key auth matrix", () => {
  it("401s a missing, malformed or unknown bearer credential", async () => {
    const none = await callRoute(v1MessagesPOST, keyReq(null, { publicId: "x", message: "hi" }));
    expect(none.status).toBe(401);

    const garbage = await callRoute(v1MessagesPOST, keyReq("wasil_deadb00f", { publicId: "x", message: "hi" }));
    expect(garbage.status).toBe(401);

    const wrongScheme = buildRequest("/api/v1/messages", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: "Basic wasil_whatever" },
      body: JSON.stringify({ publicId: "x", message: "hi" }),
    });
    expect((await callRoute(v1MessagesPOST, wrongScheme)).status).toBe(401);
  });

  it("401s a revoked key (fail-closed)", async () => {
    const org = await seedOrg();
    const key = await seedKey(org.id, { revoked: true });
    const res = await callRoute(v1MessagesPOST, keyReq(key, { publicId: "x", message: "hi" }));
    expect(res.status).toBe(401);
    // TQ-3 (r3): a rejected key must not bump usage telemetry.
    const row = await db.apiKey.findFirst({ where: { orgId: org.id } });
    expect(row?.lastUsedAt).toBeNull();
  });

  it("403s a key when the org is platform-suspended (R3 SEC-4 — parity with requireAuth)", async () => {
    const org = await seedOrg({ suspendedAt: new Date() });
    const key = await seedKey(org.id);
    const res = await callRoute(v1MessagesPOST, keyReq(key, { publicId: "x", message: "hi" }));
    expect(res.status).toBe(403);
    expect((await jsonOf(res)).code).toBe("FORBIDDEN");
  });

  it("403s a key whose declared scopes lack messages:send (fail-closed)", async () => {
    const org = await seedOrg();
    const key = await seedKey(org.id, { scopes: ["other:scope"] });
    const res = await callRoute(v1MessagesPOST, keyReq(key, { publicId: "x", message: "hi" }));
    expect(res.status).toBe(403);
  });

  it("404s another org's publicId — the key cannot reach across tenants", async () => {
    const orgA = await seedOrg();
    const orgB = await seedOrg();
    const agentB = await seedAgent(orgB.id, { status: "ACTIVE" });
    const key = await seedKey(orgA.id);
    const res = await callRoute(v1MessagesPOST, keyReq(key, { publicId: agentB.publicId, message: "hi" }));
    expect(res.status).toBe(404);
    const body = await jsonOf(res);
    expect(String(body.message)).not.toContain(agentB.id);
  });

  it("409s a valid key hitting its own PAUSED agent (route-level gate, before the engine)", async () => {
    const org = await seedOrg();
    const agent = await seedAgent(org.id, { status: "PAUSED" });
    const key = await seedKey(org.id);
    const res = await callRoute(v1MessagesPOST, keyReq(key, { publicId: agent.publicId, message: "hi" }));
    expect(res.status).toBe(409);
    expect((await jsonOf(res)).code).toBe("AGENT_PAUSED");
  });
});
