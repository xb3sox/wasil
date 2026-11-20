import { describe, expect, it } from "vitest";
import { POST as publishPOST } from "@/app/api/agents/[id]/publish/route";
import { GET as versionsGET } from "@/app/api/agents/[id]/versions/route";
import { GET as versionGET } from "@/app/api/agents/[id]/versions/[version]/route";
import { POST as rollbackPOST } from "@/app/api/agents/[id]/rollback/route";
import { db } from "@/lib/db";
import { parseJson } from "@/lib/server/json";
import type { AgentDTO } from "@/lib/types";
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
 * ISSUE-124 — agent version rollback + history APIs.
 *
 * Laws pinned here:
 * - Rollback restores the SNAPSHOT config but mints a NEW version (forward-
 *   only history) and keeps operational status (PAUSED stays PAUSED).
 * - Restoring when the live config already matches the target is a no-op —
 *   no version churn (publish GATE-1 symmetry).
 * - History reads are org-scoped like every agent route; rollback honors the
 *   AGENT_MANAGER gate; audit row `agent.rollback` carries from/to metadata.
 */

async function seedManager(orgPlan = "BUSINESS") {
  const org = await seedOrg({ plan: orgPlan });
  const user = await seedUser();
  await seedMembership(user.id, org.id, "ADMIN");
  const token = await seedSessionFor(user.id);
  return { org, token };
}

function publishReq(agentId: string, token: string, orgId: string) {
  const req = buildRequest(`/api/agents/${agentId}/publish`, { method: "POST" });
  return callRoute(publishPOST, req, {
    scopeHeaders: authHeaders(token, orgId, uniqueIp()),
    params: { id: agentId },
  });
}

function rollbackReq(agentId: string, token: string, orgId: string, body: unknown) {
  const req = buildRequest(`/api/agents/${agentId}/rollback`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  return callRoute(rollbackPOST, req, {
    scopeHeaders: authHeaders(token, orgId, uniqueIp()),
    params: { id: agentId },
  });
}

function versionsReq(agentId: string, token: string, orgId: string) {
  const req = buildRequest(`/api/agents/${agentId}/versions`, { method: "GET" });
  return callRoute(versionsGET, req, {
    scopeHeaders: authHeaders(token, orgId, uniqueIp()),
    params: { id: agentId },
  });
}

function versionReq(agentId: string, version: string, token: string, orgId: string) {
  const req = buildRequest(`/api/agents/${agentId}/versions/${version}`, { method: "GET" });
  return callRoute(versionGET, req, {
    scopeHeaders: authHeaders(token, orgId, uniqueIp()),
    params: { id: agentId, version },
  });
}

describe("GET /api/agents/[id]/versions — history index", () => {
  it("returns versions desc with ISO timestamps; empty for a never-published agent", async () => {
    const { org, token } = await seedManager();
    const agent = await seedAgent(org.id, { status: "DRAFT" });

    const empty = await versionsReq(agent.id, token, org.id);
    expect(empty.status).toBe(200);
    expect(await jsonOf(empty)).toEqual([]);

    await publishReq(agent.id, token, org.id); // v2
    await db.agent.update({ where: { id: agent.id }, data: { greeting: "مرحبًا مجددًا" } });
    await publishReq(agent.id, token, org.id); // v3

    const res = await versionsReq(agent.id, token, org.id);
    expect(res.status).toBe(200);
    const list = await jsonOf<{ version: number; publishedAt: string }[]>(res);
    expect(list.map((v) => v.version)).toEqual([3, 2]);
    for (const v of list) expect(() => new Date(v.publishedAt).toISOString()).not.toThrow();
  });

  it("cross-org agent → 404", async () => {
    const { org } = await seedManager();
    const agent = await seedAgent(org.id);
    const other = await seedManager();
    const res = await versionsReq(agent.id, other.token, other.org.id);
    expect(res.status).toBe(404);
  });
});

describe("GET /api/agents/[id]/versions/[version] — snapshot read", () => {
  it("returns the parsed snapshot DTO of the requested version", async () => {
    const { org, token } = await seedManager();
    const agent = await seedAgent(org.id, { status: "DRAFT", name: "النسخة الأولى" });
    await publishReq(agent.id, token, org.id); // v2 with name "النسخة الأولى"
    await db.agent.update({ where: { id: agent.id }, data: { name: "اسم معدّل" } });
    await publishReq(agent.id, token, org.id); // v3

    const res = await versionReq(agent.id, "2", token, org.id);
    expect(res.status).toBe(200);
    const dto = await jsonOf<AgentDTO>(res);
    expect(dto.name).toBe("النسخة الأولى");
    expect(dto.version).toBe(2);
  });

  it("unknown version → 404; malformed version → 400; cross-org → 404", async () => {
    const { org, token } = await seedManager();
    const agent = await seedAgent(org.id);
    await publishReq(agent.id, token, org.id);

    expect((await versionReq(agent.id, "99", token, org.id)).status).toBe(404);
    expect((await versionReq(agent.id, "abc", token, org.id)).status).toBe(400);

    const other = await seedManager();
    expect((await versionReq(agent.id, "2", other.token, other.org.id)).status).toBe(404);
  });
});

describe("POST /api/agents/[id]/rollback — restore", () => {
  it("restores snapshot config, mints a new version, keeps status, audits", async () => {
    const { org, token } = await seedManager();
    const agent = await seedAgent(org.id, { status: "DRAFT", name: "الاسم الأصلي" });
    await publishReq(agent.id, token, org.id); // v2 — snapshot the ORIGINAL config

    // Drift the live config, then publish the drift as v3.
    await db.agent.update({
      where: { id: agent.id },
      data: {
        name: "اسم محسّن",
        greeting: "تحية جديدة",
        instructions: "تعليمات جديدة",
        temperature: 0.9,
        allowedOrigins: JSON.stringify(["drift.com"]),
      },
    });
    await publishReq(agent.id, token, org.id); // v3
    const before = await db.agent.findUnique({ where: { id: agent.id } });
    expect(before?.version).toBe(3);

    const res = await rollbackReq(agent.id, token, org.id, { version: 2 });
    expect(res.status).toBe(200);
    const dto = await jsonOf<AgentDTO>(res);
    expect(dto.version).toBe(4); // forward-only: rollback mints v4
    expect(dto.name).toBe("الاسم الأصلي");
    expect(dto.greeting).toBeNull(); // seed default restored (snapshot had no greeting)
    expect(dto.temperature).toBe(0.4); // seed default
    expect(dto.allowedOrigins).toEqual([]);

    // Row matches the restored config; status untouched (ACTIVE).
    const row = await db.agent.findUnique({ where: { id: agent.id } });
    expect(row?.name).toBe("الاسم الأصلي");
    expect(row?.status).toBe("ACTIVE");

    // Append-only history: v2, v3, v4 — and v4's snapshot IS the restored config.
    const versions = await db.agentVersion.findMany({ where: { agentId: agent.id }, orderBy: { version: "asc" } });
    expect(versions.map((v) => v.version)).toEqual([2, 3, 4]);
    const v4 = parseJson<AgentDTO | null>(versions[2].snapshot, null);
    expect(v4?.name).toBe("الاسم الأصلي");
    expect(v4?.version).toBe(4);
    expect(v4?.status).toBe("ACTIVE");

    // Audit row with from/to metadata.
    const auditRow = await db.auditEvent.findFirst({
      where: { orgId: org.id, action: "agent.rollback", resourceRef: agent.id },
    });
    const meta = parseJson<{ fromVersion: number; restoredTo: number; newVersion: number } | null>(auditRow?.metadata ?? "null", null);
    expect(meta).toMatchObject({ fromVersion: 3, restoredTo: 2, newVersion: 4 });
  });

  it("idempotent: restoring when config already matches does NOT mint a version", async () => {
    const { org, token } = await seedManager();
    const agent = await seedAgent(org.id, { status: "DRAFT" });
    await publishReq(agent.id, token, org.id); // v2
    await db.agent.update({ where: { id: agent.id }, data: { greeting: "تحية" } });
    await publishReq(agent.id, token, org.id); // v3

    const first = await rollbackReq(agent.id, token, org.id, { version: 2 });
    expect(first.status).toBe(200);
    expect((await jsonOf<AgentDTO>(first)).version).toBe(4);

    // Live config now equals v2 — restoring to v2 again is a no-op.
    const second = await rollbackReq(agent.id, token, org.id, { version: 2 });
    expect(second.status).toBe(200);
    expect((await jsonOf<AgentDTO>(second)).version).toBe(4); // unchanged
    expect(await db.agentVersion.count({ where: { agentId: agent.id } })).toBe(3); // v2, v3, v4 only
  });

  it("PAUSED agent stays PAUSED; the minted snapshot embeds the current status", async () => {
    const { org, token } = await seedManager();
    const agent = await seedAgent(org.id, { status: "DRAFT" });
    await publishReq(agent.id, token, org.id); // v2
    await db.agent.update({ where: { id: agent.id }, data: { greeting: "ثانية" } });
    await publishReq(agent.id, token, org.id); // v3
    await db.agent.update({ where: { id: agent.id }, data: { status: "PAUSED" } });

    const res = await rollbackReq(agent.id, token, org.id, { version: 2 });
    expect(res.status).toBe(200);
    const dto = await jsonOf<AgentDTO>(res);
    expect(dto.status).toBe("PAUSED"); // operational state is not config
    expect(dto.greeting).toBeNull(); // …but the config IS restored

    const latest = await db.agentVersion.findFirst({ where: { agentId: agent.id }, orderBy: { version: "desc" } });
    const snap = parseJson<AgentDTO | null>(latest?.snapshot ?? "null", null);
    expect(snap?.status).toBe("PAUSED");
    expect(snap?.version).toBe(4);
  });

  it("unknown version → 404; cross-org agent → 404; below AGENT_MANAGER → 403", async () => {
    const { org, token } = await seedManager();
    const agent = await seedAgent(org.id);
    await publishReq(agent.id, token, org.id);

    expect((await rollbackReq(agent.id, token, org.id, { version: 99 })).status).toBe(404);

    const other = await seedManager();
    expect((await rollbackReq(agent.id, other.token, other.org.id, { version: 2 })).status).toBe(404);

    // SUPPORT_AGENT is below the AGENT_MANAGER gate.
    const supportOrg = await seedOrg({ plan: "BUSINESS" });
    const supportUser = await seedUser();
    await seedMembership(supportUser.id, supportOrg.id, "SUPPORT_AGENT");
    const supportToken = await seedSessionFor(supportUser.id);
    expect((await rollbackReq(agent.id, supportToken, supportOrg.id, { version: 2 })).status).toBe(403);

    // Malformed body → 400 (zod).
    expect((await rollbackReq(agent.id, token, org.id, { version: "two" })).status).toBe(400);
  });

  it("restored agent re-publishes idempotently (GATE-1 stays coherent after rollback)", async () => {
    const { org, token } = await seedManager();
    const agent = await seedAgent(org.id, { status: "DRAFT" });
    await publishReq(agent.id, token, org.id); // v2
    await db.agent.update({ where: { id: agent.id }, data: { name: "مؤقت" } });
    await publishReq(agent.id, token, org.id); // v3
    await rollbackReq(agent.id, token, org.id, { version: 2 }); // v4 == v2 config

    // Live config == last snapshot (v4) → publish update is a no-op.
    const res = await publishReq(agent.id, token, org.id);
    expect(res.status).toBe(200);
    expect((await jsonOf<AgentDTO>(res)).version).toBe(4);
    expect(await db.agentVersion.count({ where: { agentId: agent.id } })).toBe(3);
  });

  // ISSUE-125 (R-1 review F1): validateForPublish now re-validates the blobs,
  // so a hand-corrupted snapshot with zod-bypassing content (unbounded
  // appointmentServices / >3 customActions / oversize widget strings /
  // oversize allowedOrigins) can never flow back into the live agent row.
  it("a corrupted snapshot blob is rejected before restore — live row untouched, no version minted", async () => {
    const { org, token } = await seedManager();
    const agent = await seedAgent(org.id, { status: "DRAFT" });
    await publishReq(agent.id, token, org.id); // v2 (valid)

    // Hand-corrupt the minted snapshot: 60 appointment services — the PATCH
    // route caps this at 50, and this blob is injected into the LLM prompt.
    const row = await db.agentVersion.findUnique({
      where: { agentId_version: { agentId: agent.id, version: 2 } },
    });
    const snap = parseJson<AgentDTO | null>(row!.snapshot, null)!;
    snap.actions = { ...snap.actions, appointmentServices: Array.from({ length: 60 }, (_, i) => `خدمة ${i}`) };
    await db.agentVersion.update({
      where: { agentId_version: { agentId: agent.id, version: 2 } },
      data: { snapshot: JSON.stringify(snap) },
    });
    await db.agent.update({ where: { id: agent.id }, data: { name: "اسم حي مختلف" } });

    const res = await rollbackReq(agent.id, token, org.id, { version: 2 });
    expect(res.status).toBe(500); // corrupt server-side state, same law as unparsable JSON
    const body = await jsonOf<{ message?: string }>(res);
    expect(body.message).toContain("لقطة غير صالحة");

    // Live row untouched; no v3 minted.
    const live = await db.agent.findUnique({ where: { id: agent.id } });
    expect(live?.name).toBe("اسم حي مختلف");
    expect(live?.version).toBe(2);
    expect(await db.agentVersion.count({ where: { agentId: agent.id } })).toBe(1);
  });

  it("an oversize allowedOrigins snapshot is rejected the same way (blob bound, not just actions)", async () => {
    const { org, token } = await seedManager();
    const agent = await seedAgent(org.id, { status: "DRAFT" });
    await publishReq(agent.id, token, org.id); // v2

    const row = await db.agentVersion.findUnique({
      where: { agentId_version: { agentId: agent.id, version: 2 } },
    });
    const snap = parseJson<AgentDTO | null>(row!.snapshot, null)!;
    snap.allowedOrigins = Array.from({ length: 25 }, (_, i) => `evil-${i}.example.com`);
    await db.agentVersion.update({
      where: { agentId_version: { agentId: agent.id, version: 2 } },
      data: { snapshot: JSON.stringify(snap) },
    });
    await db.agent.update({ where: { id: agent.id }, data: { name: "لا تستعده" } });

    const res = await rollbackReq(agent.id, token, org.id, { version: 2 });
    expect(res.status).toBe(500);
    const live = await db.agent.findUnique({ where: { id: agent.id } });
    expect(live?.name).toBe("لا تستعده");
    expect(await db.agentVersion.count({ where: { agentId: agent.id } })).toBe(1);
  });
});
