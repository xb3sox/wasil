import { describe, expect, it } from "vitest";
import { POST as textPOST } from "@/app/api/knowledge/text/route";
import { db } from "@/lib/db";
import {
  authHeaders,
  buildRequest,
  callRoute,
  seedMembership,
  seedOrg,
  seedSessionFor,
  seedUser,
  uniqueIp,
  uniq,
} from "./helpers";

/**
 * Audit r5 (R5B-2): the knowledge-source plan cap was a plain check-then-act —
 * every sibling cap (agents, duplicate, api-keys, webhooks) enforces the count
 * + create inside ONE transaction. The cap check now runs inside the same
 * transaction as the create; this pin exercises the cap through the API so
 * the plan ceiling cannot silently regress to an open gate.
 * TRIAL = 5 knowledge sources (plans.ts).
 */

describe("POST /api/knowledge/text — plan cap through the transactional path (audit r5)", () => {
  it("429s once the TRIAL source cap is reached, and the overshooting row is never created", async () => {
    const org = await seedOrg({ plan: "TRIAL" });
    const user = await seedUser();
    await seedMembership(user.id, org.id, "AGENT_MANAGER");
    const token = await seedSessionFor(user.id);

    // Seed the cap directly: avoids depending on the ingest/embedding
    // pipeline (a real create would land FAILED without a provider and un-fill
    // the cap — FAILED rows don't count toward usedSources).
    for (let i = 0; i < 5; i++) {
      await db.knowledgeSource.create({
        data: { orgId: org.id, type: "TEXT", title: `مصدر ${i}`, status: "PENDING" },
      });
    }

    const req = buildRequest("/api/knowledge/text", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ title: uniq("مصدر زائد"), text: "نص تجريبي طويل بما يكفي لاجتياز الحد الأدنى للتحقق" }),
    });
    const res = await callRoute(textPOST, req, {
      scopeHeaders: authHeaders(token, org.id, uniqueIp()),
    });
    expect(res.status).toBe(429);
    expect(await db.knowledgeSource.count({ where: { orgId: org.id } })).toBe(5);
  });
});
