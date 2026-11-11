import { describe, expect, it } from "vitest";
import { POST as publishPOST } from "@/app/api/agents/[id]/publish/route";
import { db } from "@/lib/db";
import {
  authHeaders,
  buildRequest,
  callRoute,
  jsonOf,
  seedAgent,
  seedMembership,
  seedOrg,
  seedSessionFor,
  seedUser,
  uniqueIp,
} from "./helpers";

/**
 * GATE-1 pin (audit r2): publishing an ACTIVE agent with an UNCHANGED config
 * is idempotent — no new AgentVersion row. The FN-5 drift check must compare
 * a CONFIG-ONLY fingerprint (version/updatedAt always differ; whole-DTO
 * comparison minted a version per click).
 */

describe("POST /api/agents/[id]/publish — re-publish idempotency (GATE-1)", () => {
  it("second publish with unchanged config does NOT mint a new version", async () => {
    const org = await seedOrg({ plan: "BUSINESS" });
    const user = await seedUser();
    await seedMembership(user.id, org.id, "ADMIN");
    const token = await seedSessionFor(user.id);
    const agent = await seedAgent(org.id, { status: "DRAFT" });

    const publishOnce = () => {
      const req = buildRequest(`/api/agents/${agent.id}/publish`, { method: "POST" });
      return callRoute(publishPOST, req, {
        scopeHeaders: authHeaders(token, org.id, uniqueIp()),
        params: { id: agent.id },
      });
    };

    const first = await publishOnce();
    expect(first.status).toBe(200);
    const firstBody = await jsonOf<{ version: number }>(first);
    expect(firstBody.version).toBe(2); // seed default version 1 → publish increments

    // Publish update WITHOUT any edit → idempotent (no version churn).
    const second = await publishOnce();
    expect(second.status).toBe(200);
    const secondBody = await jsonOf<{ version: number }>(second);
    expect(secondBody.version).toBe(firstBody.version);

    const versions = await db.agentVersion.findMany({ where: { agentId: agent.id } });
    expect(versions).toHaveLength(1); // exactly one snapshot
    const fresh = await db.agent.findUnique({ where: { id: agent.id } });
    expect(fresh?.version).toBe(2);
    expect(fresh?.status).toBe("ACTIVE");
  });

  it("publishing after an edit DOES mint a new version snapshot", async () => {
    const org = await seedOrg({ plan: "BUSINESS" });
    const user = await seedUser();
    await seedMembership(user.id, org.id, "ADMIN");
    const token = await seedSessionFor(user.id);
    const agent = await seedAgent(org.id, { status: "ACTIVE" }); // already ACTIVE

    const publishOnce = () => {
      const req = buildRequest(`/api/agents/${agent.id}/publish`, { method: "POST" });
      return callRoute(publishPOST, req, {
        scopeHeaders: authHeaders(token, org.id, uniqueIp()),
        params: { id: agent.id },
      });
    };

    const baseline = await publishOnce(); // snapshots current config (first ACTIVE publish)
    expect(baseline.status).toBe(200);
    const baselineBody = await jsonOf<{ version: number }>(baseline);
    expect(baselineBody.version).toBe(2); // seed default version 1 → publish increments

    // Edit → drift → publish must snapshot.
    await db.agent.update({ where: { id: agent.id }, data: { greeting: "مرحبًا بكم" } });
    const drifted = await publishOnce();
    expect(drifted.status).toBe(200);
    const driftedBody = await jsonOf<{ version: number }>(drifted);
    expect(driftedBody.version).toBe(baselineBody.version + 1);
    expect((await db.agentVersion.findMany({ where: { agentId: agent.id } })).length).toBe(2);
  });
});
