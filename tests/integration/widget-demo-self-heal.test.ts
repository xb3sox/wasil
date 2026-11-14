import { describe, expect, it } from "vitest";
import { findAgentForWidget } from "@/lib/server/demo";
import { db } from "@/lib/db";
import { uniq } from "./helpers";

/**
 * ISSUE-086 — widget demo self-heal.
 * Pins:
 *  - a missing public-demo agent row on an unseeded DB heals the demo dataset
 *    (mirrors the demo-login self-heal) instead of answering a correct embed
 *    code with the misleading "invalid embed" boot error;
 *  - non-demo publicIds NEVER trigger seeding — no write side effect for
 *    arbitrary embed ids (org count unchanged);
 *  - an existing row is returned untouched (fast path), and the heal is
 *    idempotent.
 */

describe("findAgentForWidget — demo self-heal (ISSUE-086)", () => {
  it("returns the existing demo agent untouched (fast path, no heal)", async () => {
    const agent = await findAgentForWidget("public-demo");
    expect(agent).not.toBeNull();
    expect(agent!.publicId).toBe("public-demo");
    expect(agent!.status).toBe("ACTIVE");
  });

  it("returns null for a missing non-demo id WITHOUT seeding anything", async () => {
    const orgsBefore = await db.organization.count();
    const missing = uniq("missing");
    const agent = await findAgentForWidget(missing);
    expect(agent).toBeNull();
    expect(await db.organization.count()).toBe(orgsBefore);
    expect(await db.agent.findUnique({ where: { publicId: missing } })).toBeNull();
  });

  it("heals a deleted public-demo row back to an ACTIVE agent with knowledge", async () => {
    // Baseline (idempotent fast path), then remove ONLY the demo agent — the
    // cascade takes its knowledge sources/chunks; the demo org's inbox
    // conversations belong to other seeded agents and survive.
    await findAgentForWidget("public-demo");
    const knowledgeBefore = await db.knowledgeSource.count({
      where: { agent: { publicId: "public-demo" } },
    });
    expect(knowledgeBefore).toBeGreaterThanOrEqual(5);
    await db.agent.delete({ where: { publicId: "public-demo" } });
    expect(await db.agent.findUnique({ where: { publicId: "public-demo" } })).toBeNull();

    const healed = await findAgentForWidget("public-demo");
    expect(healed).not.toBeNull();
    expect(healed!.status).toBe("ACTIVE");
    expect(await db.knowledgeSource.count({ where: { agent: { publicId: "public-demo" } } })).toBeGreaterThanOrEqual(5);

    // Second call takes the fast path — same row, no re-seed churn.
    const again = await findAgentForWidget("public-demo");
    expect(again!.id).toBe(healed!.id);
  });
});
