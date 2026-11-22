import { describe, expect, it } from "vitest";
import { GET as convListGET } from "@/app/api/conversations/route";
import { PATCH as convPATCH } from "@/app/api/conversations/[id]/route";
import { db } from "@/lib/db";
import { hashToken } from "@/lib/server/auth";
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
 * ISSUE-127 C2 — pinned conversations (keep-in-view).
 *  - PATCH /api/conversations/[id] { pinned }: SUPPORT_AGENT+ (VIEWER 403),
 *    org-scoped (cross-org 404), zod-validated; pinnedAt is server-derived —
 *    stamped on pin, cleared on unpin, PRESERVED on a redundant re-pin (no
 *    timestamp churn, ordering stays stable).
 *  - GET /api/conversations ordering: pinned DESC, pinnedAt DESC (within
 *    pinned), lastMessageAt DESC (rest) — and pinned stays orthogonal to the
 *    existing filters: a filtered list still shows pinned-first among matches.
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

/** Convenience seed: a conversation with an explicit title + lastMessageAt. */
async function seededConv(
  orgId: string,
  agentId: string,
  opts: { title: string; lastMessageAt: Date },
) {
  const conv = await seedConversation(orgId, agentId, hashToken(uniq("sess")), uniq("visitor"));
  return db.conversation.update({
    where: { id: conv.id },
    data: { title: opts.title, lastMessageAt: opts.lastMessageAt },
  });
}

const MIN = 60_000;

describe("PATCH /api/conversations/[id] — pin/unpin (ISSUE-127 C2)", () => {
  it("401 unauthenticated", async () => {
    const res = await callRoute(
      convPATCH,
      jsonReq("/api/conversations/x", "PATCH", { pinned: true }),
      { params: { id: "x" } },
    );
    expect(res.status).toBe(401);
  });

  it("403 VIEWER — pinning is an acting-role action (guard matrix parity)", async () => {
    const viewer = await actor("VIEWER");
    const agent = await seedAgent(viewer.org.id);
    const conv = await seededConv(viewer.org.id, agent.id, {
      title: uniq("زيارة"),
      lastMessageAt: new Date(),
    });
    const res = await callRoute(
      convPATCH,
      jsonReq(`/api/conversations/${conv.id}`, "PATCH", { pinned: true }),
      { scopeHeaders: authHeaders(viewer.token, viewer.org.id, uniqueIp()), params: { id: conv.id } },
    );
    expect(res.status).toBe(403);
  });

  it("404 cross-org conversation (tenant isolation, no existence leak)", async () => {
    const orgA = await actor();
    const outsider = await actor();
    const agent = await seedAgent(orgA.org.id);
    const conv = await seededConv(orgA.org.id, agent.id, {
      title: uniq("خاص"),
      lastMessageAt: new Date(),
    });
    const res = await callRoute(
      convPATCH,
      jsonReq(`/api/conversations/${conv.id}`, "PATCH", { pinned: true }),
      { scopeHeaders: authHeaders(outsider.token, outsider.org.id, uniqueIp()), params: { id: conv.id } },
    );
    expect(res.status).toBe(404);
  });

  it("400 non-boolean pinned (zod payload validation)", async () => {
    const { org, token } = await actor();
    const agent = await seedAgent(org.id);
    const conv = await seededConv(org.id, agent.id, {
      title: uniq("تحقق"),
      lastMessageAt: new Date(),
    });
    const res = await callRoute(
      convPATCH,
      jsonReq(`/api/conversations/${conv.id}`, "PATCH", { pinned: "yes" }),
      { scopeHeaders: authHeaders(token, org.id, uniqueIp()), params: { id: conv.id } },
    );
    expect(res.status).toBe(400);
  });

  it("pins: sets pinned + server-stamped pinnedAt, DTO carries the flag", async () => {
    const { org, token } = await actor();
    const agent = await seedAgent(org.id);
    const before = Date.now();
    const conv = await seededConv(org.id, agent.id, {
      title: uniq("تثبيت"),
      lastMessageAt: new Date(),
    });

    const res = await callRoute(
      convPATCH,
      jsonReq(`/api/conversations/${conv.id}`, "PATCH", { pinned: true }),
      { scopeHeaders: authHeaders(token, org.id, uniqueIp()), params: { id: conv.id } },
    );
    expect(res.status).toBe(200);
    const body = await jsonOf<{ pinned: boolean }>(res);
    expect(body.pinned).toBe(true);

    const row = await db.conversation.findUnique({ where: { id: conv.id } });
    expect(row?.pinned).toBe(true);
    expect(row?.pinnedAt).toBeInstanceOf(Date);
    expect((row?.pinnedAt as Date).getTime()).toBeGreaterThanOrEqual(before);
  });

  it("unpins: clears both the flag and the stamp", async () => {
    const { org, token } = await actor();
    const agent = await seedAgent(org.id);
    const conv = await seededConv(org.id, agent.id, {
      title: uniq("إلغاء"),
      lastMessageAt: new Date(),
    });
    await callRoute(
      convPATCH,
      jsonReq(`/api/conversations/${conv.id}`, "PATCH", { pinned: true }),
      { scopeHeaders: authHeaders(token, org.id, uniqueIp()), params: { id: conv.id } },
    );

    const res = await callRoute(
      convPATCH,
      jsonReq(`/api/conversations/${conv.id}`, "PATCH", { pinned: false }),
      { scopeHeaders: authHeaders(token, org.id, uniqueIp()), params: { id: conv.id } },
    );
    expect(res.status).toBe(200);
    const body = await jsonOf<{ pinned: boolean }>(res);
    expect(body.pinned).toBe(false);
    expect(await db.conversation.findUnique({ where: { id: conv.id } })).toMatchObject({
      pinned: false,
      pinnedAt: null,
    });
  });

  it("re-pin is a no-op: the original pinnedAt survives (no ordering churn)", async () => {
    const { org, token } = await actor();
    const agent = await seedAgent(org.id);
    const conv = await seededConv(org.id, agent.id, {
      title: uniq("مستقر"),
      lastMessageAt: new Date(),
    });
    await callRoute(
      convPATCH,
      jsonReq(`/api/conversations/${conv.id}`, "PATCH", { pinned: true }),
      { scopeHeaders: authHeaders(token, org.id, uniqueIp()), params: { id: conv.id } },
    );
    // Deterministic stamp — immune to same-millisecond ties.
    const stamp = new Date(Date.now() - 30 * MIN);
    await db.conversation.update({ where: { id: conv.id }, data: { pinnedAt: stamp } });

    const res = await callRoute(
      convPATCH,
      jsonReq(`/api/conversations/${conv.id}`, "PATCH", { pinned: true }),
      { scopeHeaders: authHeaders(token, org.id, uniqueIp()), params: { id: conv.id } },
    );
    expect(res.status).toBe(200);
    expect(await db.conversation.findUnique({ where: { id: conv.id } })).toMatchObject({
      pinned: true,
      pinnedAt: stamp,
    });
  });
});

describe("GET /api/conversations — pinned-first ordering (ISSUE-127 C2)", () => {
  it("orders pinned DESC, pinnedAt DESC (within pinned), lastMessageAt DESC (rest)", async () => {
    const { org, token } = await actor();
    const agent = await seedAgent(org.id);
    const now = Date.now();
    const fresh = await seededConv(org.id, agent.id, { title: uniq("حديثة"), lastMessageAt: new Date(now) });
    const mid = await seededConv(org.id, agent.id, { title: uniq("متوسطة"), lastMessageAt: new Date(now - 10 * MIN) });
    const stale = await seededConv(org.id, agent.id, { title: uniq("قديمة"), lastMessageAt: new Date(now - 24 * 60 * MIN) });

    const list = async () => {
      const res = await callRoute(convListGET, buildRequest("/api/conversations"), {
        scopeHeaders: authHeaders(token, org.id, uniqueIp()),
      });
      expect(res.status).toBe(200);
      return jsonOf<{ conversations: { id: string; pinned: boolean }[] }>(res).then((b) => b.conversations);
    };

    // Freshness order before any pin.
    expect((await list()).map((c) => c.id)).toEqual([fresh.id, mid.id, stale.id]);

    // Pin the STALEST row — it jumps above everything.
    const pin = (id: string, pinned: boolean) =>
      callRoute(convPATCH, jsonReq(`/api/conversations/${id}`, "PATCH", { pinned }), {
        scopeHeaders: authHeaders(token, org.id, uniqueIp()),
        params: { id },
      });
    expect((await pin(stale.id, true)).status).toBe(200);
    let rows = await list();
    expect(rows.map((c) => c.id)).toEqual([stale.id, fresh.id, mid.id]);
    expect(rows[0]?.pinned).toBe(true);

    // A newer pin outranks it inside the pinned section (pinnedAt DESC).
    expect((await pin(mid.id, true)).status).toBe(200);
    // Deterministic stamps — two same-millisecond pins would fall through to
    // lastMessageAt and make the assertion flaky.
    await db.conversation.update({ where: { id: stale.id }, data: { pinnedAt: new Date(now - 60 * MIN) } });
    await db.conversation.update({ where: { id: mid.id }, data: { pinnedAt: new Date(now - 30 * MIN) } });
    expect((await list()).map((c) => c.id)).toEqual([mid.id, stale.id, fresh.id]);

    // Unpin — the row returns to its freshness band, the other pin stays up.
    expect((await pin(mid.id, false)).status).toBe(200);
    expect((await list()).map((c) => c.id)).toEqual([stale.id, fresh.id, mid.id]);
  });

  it("pinned is orthogonal to filters: a q-filtered list stays pinned-first among matches", async () => {
    const { org, token } = await actor();
    const agent = await seedAgent(org.id);
    const now = Date.now();
    const needle = uniq("شحن");
    // Two rows match the needle; the OLDER one is pinned and must still lead.
    const matchOld = await seededConv(org.id, agent.id, { title: `${needle} — الرياض`, lastMessageAt: new Date(now - 24 * 60 * MIN) });
    const matchNew = await seededConv(org.id, agent.id, { title: `${needle} — جدة`, lastMessageAt: new Date(now) });
    // A non-matching row proves the filter is actually applied.
    await seededConv(org.id, agent.id, { title: uniq("غير مطابق"), lastMessageAt: new Date(now) });
    await db.conversation.update({
      where: { id: matchOld.id },
      data: { pinned: true, pinnedAt: new Date(now - 5 * MIN) },
    });

    const res = await callRoute(convListGET, buildRequest(`/api/conversations?q=${encodeURIComponent(needle)}`), {
      scopeHeaders: authHeaders(token, org.id, uniqueIp()),
    });
    expect(res.status).toBe(200);
    const body = await jsonOf<{ conversations: { id: string; pinned: boolean }[]; hasMore: boolean }>(res);
    expect(body.conversations.map((c) => c.id)).toEqual([matchOld.id, matchNew.id]);
    expect(body.conversations[0]?.pinned).toBe(true);
    expect(body.hasMore).toBe(false);
  });
});
