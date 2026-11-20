import { describe, expect, it } from "vitest";
import { GET as labelsGET, POST as labelsPOST } from "@/app/api/labels/route";
import { DELETE as labelDELETE, PATCH as labelPATCH } from "@/app/api/labels/[id]/route";
import { GET as convListGET } from "@/app/api/conversations/route";
import { GET as convGET, PATCH as convPATCH } from "@/app/api/conversations/[id]/route";
import { GET as assigneesGET } from "@/app/api/conversations/assignees/route";
import { db } from "@/lib/db";
import {
  authHeaders,
  buildRequest,
  callRoute,
  jsonOf,
  seedAgent,
  seedConversation,
  seedMembership,
  seedOrg,
  seedSessionFor,
  seedUser,
  uniq,
  uniqueIp,
} from "./helpers";

/**
 * ISSUE-122 — inbox collaboration v1 (labels / priorities / assign-to-member).
 * Pins the guard-matrix + tenant-isolation contracts of the triage surface:
 *  - PATCH /api/conversations/[id]: priority, assignedUserId (member-of-org,
 *    acting-role validated), labelIds (replace-set, org-scoped, capped).
 *  - /api/labels: SUPPORT_AGENT create (unique per org, capped), AGENT_MANAGER
 *    update/delete, cascade removes join rows only.
 *  - /api/conversations list filters: priority / assignedUserId / labelId are
 *    server-side and org-scoped.
 *  - /api/conversations/assignees: id+name only, VIEWER excluded.
 */

async function actor(role = "SUPPORT_AGENT") {
  const org = await seedOrg();
  const user = await seedUser();
  await seedMembership(user.id, org.id, role);
  const token = await seedSessionFor(user.id);
  return { org, user, token };
}

function jsonReq(url: string, method: string, body: unknown) {
  return buildRequest(url, {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("PATCH /api/conversations/[id] — triage metadata", () => {
  it("sets priority, writes the audit row, and returns the enriched DTO", async () => {
    const { org, token } = await actor();
    const agent = await seedAgent(org.id);
    const conv = await seedConversation(org.id, agent.id, uniq("hash"), uniq("visitor"));

    const res = await callRoute(
      convPATCH,
      jsonReq(`/api/conversations/${conv.id}`, "PATCH", { priority: "URGENT" }),
      { scopeHeaders: authHeaders(token, org.id, uniqueIp()), params: { id: conv.id } },
    );
    expect(res.status).toBe(200);
    const body = await jsonOf<{ priority: string; labels: unknown[] }>(res);
    expect(body.priority).toBe("URGENT");
    expect(Array.isArray(body.labels)).toBe(true);

    expect(await db.conversation.findUnique({ where: { id: conv.id } })).toMatchObject({ priority: "URGENT" });
    expect(
      await db.auditEvent.count({ where: { orgId: org.id, action: "conversation.priority_set" } }),
    ).toBe(1);
  });

  it("rejects an invalid priority value (zod, 400)", async () => {
    const { org, token } = await actor();
    const agent = await seedAgent(org.id);
    const conv = await seedConversation(org.id, agent.id, uniq("hash"), uniq("visitor"));

    const res = await callRoute(
      convPATCH,
      jsonReq(`/api/conversations/${conv.id}`, "PATCH", { priority: "YESTERDAY" }),
      { scopeHeaders: authHeaders(token, org.id, uniqueIp()), params: { id: conv.id } },
    );
    expect(res.status).toBe(400);
  });

  it("assigns to a fellow acting member and unassigns via null", async () => {
    const { org, token } = await actor();
    const agent = await seedAgent(org.id);
    const conv = await seedConversation(org.id, agent.id, uniq("hash"), uniq("visitor"));
    const mate = await seedUser();
    await seedMembership(mate.id, org.id, "SUPPORT_AGENT");

    const res = await callRoute(
      convPATCH,
      jsonReq(`/api/conversations/${conv.id}`, "PATCH", { assignedUserId: mate.id }),
      { scopeHeaders: authHeaders(token, org.id, uniqueIp()), params: { id: conv.id } },
    );
    expect(res.status).toBe(200);
    const body = await jsonOf<{ assignedUserId: string | null; assignedUserName: string | null }>(res);
    expect(body.assignedUserId).toBe(mate.id);
    expect(body.assignedUserName).toBe(mate.name);

    const un = await callRoute(
      convPATCH,
      jsonReq(`/api/conversations/${conv.id}`, "PATCH", { assignedUserId: null }),
      { scopeHeaders: authHeaders(token, org.id, uniqueIp()), params: { id: conv.id } },
    );
    expect(un.status).toBe(200);
    expect(await db.conversation.findUnique({ where: { id: conv.id } })).toMatchObject({ assignedUserId: null });
  });

  it("refuses a foreign-org user id (400, not a silent write)", async () => {
    const { org, token } = await actor();
    const agent = await seedAgent(org.id);
    const conv = await seedConversation(org.id, agent.id, uniq("hash"), uniq("visitor"));

    const orgB = await seedOrg();
    const stranger = await seedUser();
    await seedMembership(stranger.id, orgB.id, "SUPPORT_AGENT");

    const res = await callRoute(
      convPATCH,
      jsonReq(`/api/conversations/${conv.id}`, "PATCH", { assignedUserId: stranger.id }),
      { scopeHeaders: authHeaders(token, org.id, uniqueIp()), params: { id: conv.id } },
    );
    expect(res.status).toBe(400);
    expect(await db.conversation.findUnique({ where: { id: conv.id } })).toMatchObject({ assignedUserId: null });
  });

  it("refuses a VIEWER member as assignee (read-only role cannot act)", async () => {
    const { org, token } = await actor();
    const agent = await seedAgent(org.id);
    const conv = await seedConversation(org.id, agent.id, uniq("hash"), uniq("visitor"));
    const viewer = await seedUser();
    await seedMembership(viewer.id, org.id, "VIEWER");

    const res = await callRoute(
      convPATCH,
      jsonReq(`/api/conversations/${conv.id}`, "PATCH", { assignedUserId: viewer.id }),
      { scopeHeaders: authHeaders(token, org.id, uniqueIp()), params: { id: conv.id } },
    );
    expect(res.status).toBe(400);
  });

  it("applies labels as a replace-set, deduping client input", async () => {
    const { org, token } = await actor();
    const agent = await seedAgent(org.id);
    const conv = await seedConversation(org.id, agent.id, uniq("hash"), uniq("visitor"));
    const l1 = await db.label.create({ data: { orgId: org.id, name: uniq("مهم"), color: "warning" } });
    const l2 = await db.label.create({ data: { orgId: org.id, name: uniq("VIP"), color: "chart-5" } });

    // Duplicate l1 in the payload — the composite PK would reject a blind write.
    const res = await callRoute(
      convPATCH,
      jsonReq(`/api/conversations/${conv.id}`, "PATCH", { labelIds: [l1.id, l2.id, l1.id] }),
      { scopeHeaders: authHeaders(token, org.id, uniqueIp()), params: { id: conv.id } },
    );
    expect(res.status).toBe(200);
    const body = await jsonOf<{ labels: { id: string }[] }>(res);
    expect(body.labels.map((l) => l.id).sort()).toEqual([l1.id, l2.id].sort());

    // Replace-set: [l2] alone removes l1.
    const res2 = await callRoute(
      convPATCH,
      jsonReq(`/api/conversations/${conv.id}`, "PATCH", { labelIds: [l2.id] }),
      { scopeHeaders: authHeaders(token, org.id, uniqueIp()), params: { id: conv.id } },
    );
    expect(res2.status).toBe(200);
    const body2 = await jsonOf<{ labels: { id: string }[] }>(res2);
    expect(body2.labels.map((l) => l.id)).toEqual([l2.id]);
  });

  it("rejects a foreign-org label id whole (400, no partial application)", async () => {
    const { org, token } = await actor();
    const agent = await seedAgent(org.id);
    const conv = await seedConversation(org.id, agent.id, uniq("hash"), uniq("visitor"));
    const own = await db.label.create({ data: { orgId: org.id, name: uniq("own") } });
    const orgB = await seedOrg();
    const foreign = await db.label.create({ data: { orgId: orgB.id, name: uniq("foreign") } });

    const res = await callRoute(
      convPATCH,
      jsonReq(`/api/conversations/${conv.id}`, "PATCH", { labelIds: [own.id, foreign.id] }),
      { scopeHeaders: authHeaders(token, org.id, uniqueIp()), params: { id: conv.id } },
    );
    expect(res.status).toBe(400);
    expect(await db.conversationLabel.count({ where: { conversationId: conv.id } })).toBe(0);
  });

  it("enforces the 10-labels-per-conversation cap (zod)", async () => {
    const { org, token } = await actor();
    const agent = await seedAgent(org.id);
    const conv = await seedConversation(org.id, agent.id, uniq("hash"), uniq("visitor"));
    const ids: string[] = [];
    for (let i = 0; i < 11; i++) {
      const l = await db.label.create({ data: { orgId: org.id, name: uniq("cap") } });
      ids.push(l.id);
    }
    const res = await callRoute(
      convPATCH,
      jsonReq(`/api/conversations/${conv.id}`, "PATCH", { labelIds: ids }),
      { scopeHeaders: authHeaders(token, org.id, uniqueIp()), params: { id: conv.id } },
    );
    expect(res.status).toBe(400);
  });

  it("404s a foreign-org conversation (no existence leak) and 403s a VIEWER author", async () => {
    const { org, token } = await actor();
    const orgB = await seedOrg();
    const agentB = await seedAgent(orgB.id);
    const convB = await seedConversation(orgB.id, agentB.id, uniq("hash"), uniq("visitor"));

    const res = await callRoute(
      convPATCH,
      jsonReq(`/api/conversations/${convB.id}`, "PATCH", { priority: "HIGH" }),
      { scopeHeaders: authHeaders(token, org.id, uniqueIp()), params: { id: convB.id } },
    );
    expect(res.status).toBe(404);

    const { org: orgV, token: tokenV } = await actor("VIEWER");
    const agentV = await seedAgent(orgV.id);
    const convV = await seedConversation(orgV.id, agentV.id, uniq("hash"), uniq("visitor"));
    const resV = await callRoute(
      convPATCH,
      jsonReq(`/api/conversations/${convV.id}`, "PATCH", { priority: "HIGH" }),
      { scopeHeaders: authHeaders(tokenV, orgV.id, uniqueIp()), params: { id: convV.id } },
    );
    expect(resV.status).toBe(403);
  });
});

describe("/api/labels — taxonomy lifecycle", () => {
  it("creates (SUPPORT_AGENT), lists org-scoped, and 409s a duplicate name", async () => {
    const { org, token } = await actor();
    const res = await callRoute(
      labelsPOST,
      jsonReq("/api/labels", "POST", { name: "عملاء VIP", color: "chart-5" }),
      { scopeHeaders: authHeaders(token, org.id, uniqueIp()) },
    );
    expect(res.status).toBe(201);
    const created = await jsonOf<{ id: string; name: string; color: string }>(res);
    expect(created.name).toBe("عملاء VIP");
    expect(created.color).toBe("chart-5");

    const dup = await callRoute(
      labelsPOST,
      jsonReq("/api/labels", "POST", { name: "عملاء VIP" }),
      { scopeHeaders: authHeaders(token, org.id, uniqueIp()) },
    );
    expect(dup.status).toBe(409);

    // Org-scoped list: a second org's labels never appear.
    const orgB = await seedOrg();
    await db.label.create({ data: { orgId: orgB.id, name: uniq("B") } });
    const list = await callRoute(labelsGET, buildRequest("/api/labels"), {
      scopeHeaders: authHeaders(token, org.id, uniqueIp()),
    });
    const body = await jsonOf<{ labels: { id: string }[] }>(list);
    expect(body.labels).toHaveLength(1);
    expect(body.labels[0].id).toBe(created.id);
  });

  it("rejects an off-token color key (zod enum)", async () => {
    const { org, token } = await actor();
    const res = await callRoute(
      labelsPOST,
      jsonReq("/api/labels", "POST", { name: "x", color: "hotpink" }),
      { scopeHeaders: authHeaders(token, org.id, uniqueIp()) },
    );
    expect(res.status).toBe(400);
  });

  it("caps the taxonomy at 50 per org (429 with an honest message)", async () => {
    const { org, token } = await actor();
    for (let i = 0; i < 49; i++) {
      await db.label.create({ data: { orgId: org.id, name: uniq("cap") } });
    }
    // 50th label through the route: allowed.
    const ok = await callRoute(
      labelsPOST,
      jsonReq("/api/labels", "POST", { name: uniq("fiftieth") }),
      { scopeHeaders: authHeaders(token, org.id, uniqueIp()) },
    );
    expect(ok.status).toBe(201);
    // 51st: refused.
    const full = await callRoute(
      labelsPOST,
      jsonReq("/api/labels", "POST", { name: uniq("over") }),
      { scopeHeaders: authHeaders(token, org.id, uniqueIp()) },
    );
    expect(full.status).toBe(429);
  });

  it("AGENT_MANAGER renames; SUPPORT_AGENT gets 403 on update and delete", async () => {
    const { org, token } = await actor();
    const label = await db.label.create({ data: { orgId: org.id, name: uniq("old") } });

    const denied = await callRoute(
      labelPATCH,
      jsonReq(`/api/labels/${label.id}`, "PATCH", { name: "جديد" }),
      { scopeHeaders: authHeaders(token, org.id, uniqueIp()), params: { id: label.id } },
    );
    expect(denied.status).toBe(403);

    const { org: orgM, token: tokenM } = await actor("AGENT_MANAGER");
    const labelM = await db.label.create({ data: { orgId: orgM.id, name: uniq("old") } });
    const ok = await callRoute(
      labelPATCH,
      jsonReq(`/api/labels/${labelM.id}`, "PATCH", { name: "مُعاد التسمية" }),
      { scopeHeaders: authHeaders(tokenM, orgM.id, uniqueIp()), params: { id: labelM.id } },
    );
    expect(ok.status).toBe(200);
    expect(await jsonOf<{ name: string }>(ok)).toMatchObject({ name: "مُعاد التسمية" });

    const deniedDel = await callRoute(
      labelDELETE,
      buildRequest(`/api/labels/${label.id}`, { method: "DELETE" }),
      { scopeHeaders: authHeaders(token, org.id, uniqueIp()), params: { id: label.id } },
    );
    expect(deniedDel.status).toBe(403);
    expect(await db.label.findUnique({ where: { id: label.id } })).not.toBeNull();
  });

  it("deleting a label cascades its join rows but keeps conversations", async () => {
    const { org, token } = await actor("AGENT_MANAGER");
    const agent = await seedAgent(org.id);
    const conv = await seedConversation(org.id, agent.id, uniq("hash"), uniq("visitor"));
    const label = await db.label.create({ data: { orgId: org.id, name: uniq("bye") } });
    await db.conversationLabel.create({
      data: { conversationId: conv.id, labelId: label.id, orgId: org.id },
    });

    const res = await callRoute(
      labelDELETE,
      buildRequest(`/api/labels/${label.id}`, { method: "DELETE" }),
      { scopeHeaders: authHeaders(token, org.id, uniqueIp()), params: { id: label.id } },
    );
    expect(res.status).toBe(200);
    expect(await db.label.findUnique({ where: { id: label.id } })).toBeNull();
    expect(await db.conversationLabel.count({ where: { labelId: label.id } })).toBe(0);
    expect(await db.conversation.findUnique({ where: { id: conv.id } })).not.toBeNull();
  });
});

describe("GET /api/conversations — triage filters (server-side)", () => {
  it("filters by priority, assignee (me/none/id) and labelId — org-scoped", async () => {
    const { org, user, token } = await actor();
    const agent = await seedAgent(org.id);
    const urgent = await seedConversation(org.id, agent.id, uniq("hash"), uniq("visitor"));
    const labeled = await seedConversation(org.id, agent.id, uniq("hash"), uniq("visitor"));
    const free = await seedConversation(org.id, agent.id, uniq("hash"), uniq("visitor"));
    await db.conversation.update({ where: { id: urgent.id }, data: { priority: "URGENT", assignedUserId: user.id } });
    const label = await db.label.create({ data: { orgId: org.id, name: uniq("تصفية") } });
    await db.conversationLabel.create({
      data: { conversationId: labeled.id, labelId: label.id, orgId: org.id },
    });

    const call = async (qs: string) => {
      const res = await callRoute(convListGET, buildRequest(`/api/conversations${qs}`), {
        scopeHeaders: authHeaders(token, org.id, uniqueIp()),
      });
      expect(res.status).toBe(200);
      return jsonOf<{ conversations: { id: string }[] }>(res);
    };

    expect((await call("?priority=URGENT")).conversations.map((c) => c.id)).toEqual([urgent.id]);
    expect((await call("?assignedUserId=me")).conversations.map((c) => c.id)).toEqual([urgent.id]);
    // "none": the two unassigned threads (order by lastMessageAt — same tick,
    // so compare as sets).
    expect(new Set((await call("?assignedUserId=none")).conversations.map((c) => c.id)))
      .toEqual(new Set([labeled.id, free.id]));
    expect((await call(`?labelId=${label.id}`)).conversations.map((c) => c.id)).toEqual([labeled.id]);
    // No filter: all three.
    expect(new Set((await call("")).conversations.map((c) => c.id)))
      .toEqual(new Set([urgent.id, labeled.id, free.id]));
  });

  it("GET /api/conversations/[id] returns priority + labels on the detail DTO", async () => {
    const { org, token } = await actor();
    const agent = await seedAgent(org.id);
    const conv = await seedConversation(org.id, agent.id, uniq("hash"), uniq("visitor"));
    const label = await db.label.create({ data: { orgId: org.id, name: uniq("detail") } });
    await db.conversation.update({ where: { id: conv.id }, data: { priority: "LOW" } });
    await db.conversationLabel.create({
      data: { conversationId: conv.id, labelId: label.id, orgId: org.id },
    });

    const res = await callRoute(convGET, buildRequest(`/api/conversations/${conv.id}`), {
      scopeHeaders: authHeaders(token, org.id, uniqueIp()),
      params: { id: conv.id },
    });
    expect(res.status).toBe(200);
    const body = await jsonOf<{ priority: string; labels: { id: string }[] }>(res);
    expect(body.priority).toBe("LOW");
    expect(body.labels.map((l) => l.id)).toEqual([label.id]);
  });
});

describe("GET /api/conversations/assignees — least-privilege candidates", () => {
  it("returns id+name of acting members only (VIEWER excluded, no email field)", async () => {
    const { org, user, token } = await actor();
    const mate = await seedUser();
    await seedMembership(mate.id, org.id, "AGENT_MANAGER");
    const viewer = await seedUser();
    await seedMembership(viewer.id, org.id, "VIEWER");

    const res = await callRoute(assigneesGET, buildRequest("/api/conversations/assignees"), {
      scopeHeaders: authHeaders(token, org.id, uniqueIp()),
    });
    expect(res.status).toBe(200);
    const body = await jsonOf<{ assignees: { id: string; name: string }[] }>(res);
    const ids = body.assignees.map((a) => a.id);
    expect(ids).toContain(user.id);
    expect(ids).toContain(mate.id);
    expect(ids).not.toContain(viewer.id);
    // Membership createdAt asc: the actor (created first) leads.
    expect(ids[0]).toBe(user.id);
    // Strict projection: no email/role keys on the wire.
    for (const a of body.assignees) {
      expect(Object.keys(a).sort()).toEqual(["id", "name"]);
    }
  });

  it("403s a VIEWER (the endpoint is SUPPORT_AGENT-gated)", async () => {
    const { org, token } = await actor("VIEWER");
    const res = await callRoute(assigneesGET, buildRequest("/api/conversations/assignees"), {
      scopeHeaders: authHeaders(token, org.id, uniqueIp()),
    });
    expect(res.status).toBe(403);
  });
});
