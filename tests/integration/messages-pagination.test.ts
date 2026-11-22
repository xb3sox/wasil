import { describe, expect, it } from "vitest";
import { GET as messagesGET } from "@/app/api/conversations/[id]/messages/route";
import { db } from "@/lib/db";
import { MESSAGES_PAGE_SIZE } from "@/lib/types";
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
  uniqueIp,
  uniq,
} from "./helpers";

/**
 * C4-b — transcript cursor pagination ("load older"). The GET used to return
 * only the newest 300 messages with no way to reach older history (audit:
 * "quiet data hiding"). Pins:
 *  - the { messages, hasMore } envelope + the backward-compatible newest
 *    window (no-cursor call = the old array's contents + hasMore),
 *  - the `before` keyset: one page of strictly-older messages, same
 *    chronological order, hasMore exact at the boundaries (300 / 301 / 600 /
 *    601) and across consecutive loads,
 *  - the (createdAt, id) tiebreak: identical timestamps never make pages
 *    overlap or skip,
 *  - cursor validation: cross-conversation / unknown / malformed cursors are
 *    a 400, never a silent empty hasMore:false page,
 *  - the auth + cross-org guard matrix.
 */

async function actor() {
  const org = await seedOrg();
  const user = await seedUser();
  await seedMembership(user.id, org.id, "SUPPORT_AGENT");
  const token = await seedSessionFor(user.id);
  return { org, token };
}

async function thread(orgId: string) {
  const agent = await seedAgent(orgId);
  return seedConversation(orgId, agent.id, uniq("hash"), uniq("visitor"));
}

/** `n` visitor messages 1s apart, content "m<i>" — deterministic order, no
 * timestamp ties (the tie case gets its own test below). */
async function seedMessages(convId: string, orgId: string, n: number) {
  const base = Date.now() - (n + 1) * 60_000;
  await db.message.createMany({
    data: Array.from({ length: n }, (_, i) => ({
      conversationId: convId,
      orgId,
      senderType: "VISITOR",
      content: `m${i}`,
      createdAt: new Date(base + i * 1000),
    })),
  });
}

function getMessages(convId: string, token: string, orgId: string, before?: string) {
  const req = buildRequest(
    `/api/conversations/${convId}/messages${before ? `?before=${encodeURIComponent(before)}` : ""}`,
  );
  return callRoute(messagesGET, req, {
    scopeHeaders: authHeaders(token, orgId, uniqueIp()),
    params: { id: convId },
  });
}

type Page = { messages: { id: string; content: string; createdAt: string }[]; hasMore: boolean };
const contents = (p: Page) => p.messages.map((m) => m.content);

describe("GET /api/conversations/[id]/messages — no cursor (newest window)", () => {
  it("returns the { messages, hasMore } envelope with the full short thread, chronological, hasMore false", async () => {
    const { org, token } = await actor();
    const conv = await thread(org.id);
    await seedMessages(conv.id, org.id, 10);

    const res = await getMessages(conv.id, token, org.id);
    expect(res.status).toBe(200);
    const body = await jsonOf<Page>(res);
    // Envelope shape — additive over the old bare array.
    expect(Object.keys(body).sort()).toEqual(["hasMore", "messages"]);
    expect(body.hasMore).toBe(false);
    // Chronological (oldest first) — the pre-C4-b contract.
    expect(contents(body)).toEqual(["m0", "m1", "m2", "m3", "m4", "m5", "m6", "m7", "m8", "m9"]);
    // DTO fields survive the envelope.
    expect(typeof body.messages[0].id).toBe("string");
    expect(typeof body.messages[0].createdAt).toBe("string");
  });

  it("caps at the page size with hasMore true — the 50 older messages are reachable, not silently hidden", async () => {
    const { org, token } = await actor();
    const conv = await thread(org.id);
    const n = MESSAGES_PAGE_SIZE + 50;
    await seedMessages(conv.id, org.id, n);

    const res = await getMessages(conv.id, token, org.id);
    expect(res.status).toBe(200);
    const body = await jsonOf<Page>(res);
    expect(body.messages).toHaveLength(MESSAGES_PAGE_SIZE);
    expect(body.hasMore).toBe(true);
    // The NEWEST 300 (m50..m349), chronological — same window the old bare
    // array served.
    expect(body.messages[0]!.content).toBe(`m${n - MESSAGES_PAGE_SIZE}`);
    expect(body.messages.at(-1)!.content).toBe(`m${n - 1}`);
  });
});

describe("GET /api/conversations/[id]/messages — before cursor (older pages)", () => {
  it("returns the strictly-older page, chronological, hasMore exact", async () => {
    const { org, token } = await actor();
    const conv = await thread(org.id);
    const n = MESSAGES_PAGE_SIZE + 50;
    await seedMessages(conv.id, org.id, n);

    const window = await jsonOf<Page>(await getMessages(conv.id, token, org.id));
    expect(window.hasMore).toBe(true);

    // Cursor = the oldest message the caller holds.
    const cursor = window.messages[0].id;
    const page = await jsonOf<Page>(await getMessages(conv.id, token, org.id, cursor));
    expect(page.messages).toHaveLength(50);
    expect(page.hasMore).toBe(false);
    expect(contents(page)).toEqual(Array.from({ length: 50 }, (_, i) => `m${i}`));
    // Strictly older than the cursor, in the same total order.
    expect(page.messages.at(-1)!.createdAt < window.messages[0]!.createdAt).toBe(true);
  });

  it("exactly 300 messages: window full + hasMore false; cursor page empty + hasMore false", async () => {
    const { org, token } = await actor();
    const conv = await thread(org.id);
    await seedMessages(conv.id, org.id, MESSAGES_PAGE_SIZE);

    const window = await jsonOf<Page>(await getMessages(conv.id, token, org.id));
    expect(window.messages).toHaveLength(MESSAGES_PAGE_SIZE);
    expect(window.hasMore).toBe(false);

    const page = await jsonOf<Page>(await getMessages(conv.id, token, org.id, window.messages[0].id));
    expect(page.messages).toHaveLength(0);
    expect(page.hasMore).toBe(false);
  });

  it("301 messages: window hasMore true; the single hidden older message is served", async () => {
    const { org, token } = await actor();
    const conv = await thread(org.id);
    await seedMessages(conv.id, org.id, MESSAGES_PAGE_SIZE + 1);

    const window = await jsonOf<Page>(await getMessages(conv.id, token, org.id));
    expect(window.messages).toHaveLength(MESSAGES_PAGE_SIZE);
    expect(window.hasMore).toBe(true);

    const page = await jsonOf<Page>(await getMessages(conv.id, token, org.id, window.messages[0].id));
    expect(contents(page)).toEqual(["m0"]);
    expect(page.hasMore).toBe(false);
  });

  it("600 messages: one older page completes the history (300 + hasMore false)", async () => {
    const { org, token } = await actor();
    const conv = await thread(org.id);
    await seedMessages(conv.id, org.id, 2 * MESSAGES_PAGE_SIZE);

    const window = await jsonOf<Page>(await getMessages(conv.id, token, org.id));
    expect(window.messages).toHaveLength(MESSAGES_PAGE_SIZE);
    expect(window.hasMore).toBe(true);

    const page = await jsonOf<Page>(await getMessages(conv.id, token, org.id, window.messages[0].id));
    expect(page.messages).toHaveLength(MESSAGES_PAGE_SIZE);
    expect(page.hasMore).toBe(false);
    expect(page.messages[0]!.content).toBe("m0");
    expect(page.messages.at(-1)!.content).toBe(`m${MESSAGES_PAGE_SIZE - 1}`);
  });

  it("601 messages: consecutive loads page through until exhausted — no overlaps, no gaps", async () => {
    const { org, token } = await actor();
    const conv = await thread(org.id);
    const n = 2 * MESSAGES_PAGE_SIZE + 1;
    await seedMessages(conv.id, org.id, n);

    const held: string[] = [];
    let cursor: string | undefined;
    let pages = 0;
    for (;;) {
      const page = await jsonOf<Page>(await getMessages(conv.id, token, org.id, cursor));
      held.push(...contents(page));
      pages += 1;
      if (!page.hasMore) break;
      cursor = page.messages[0].id; // the new oldest held message
      expect(pages).toBeLessThan(5); // runaway-loop guard
    }
    expect(pages).toBe(3); // newest window + 2 older pages
    // Every message exactly once — no overlaps, no gaps. (Accumulation order
    // is window-then-backwards-pages, so exact-once coverage is the invariant,
    // not chronological order.)
    expect(held).toHaveLength(n);
    expect(new Set(held).size).toBe(n);
    expect(held).toEqual(expect.arrayContaining(Array.from({ length: n }, (_, i) => `m${i}`)));
  });

  it("identical createdAt: the id tiebreak keeps pages disjoint and gap-free", async () => {
    const { org, token } = await actor();
    const conv = await thread(org.id);
    // Same-millisecond burst (webhook replay shape) with lexicographic ids.
    const at = new Date();
    await db.message.createMany({
      data: ["tie-0", "tie-1", "tie-2", "tie-3", "tie-4"].map((id) => ({
        id,
        conversationId: conv.id,
        orgId: org.id,
        senderType: "VISITOR",
        content: id,
        createdAt: at,
      })),
    });

    // Total order is (createdAt asc, id asc) — regardless of identical times.
    const window = await jsonOf<Page>(await getMessages(conv.id, token, org.id));
    expect(contents(window)).toEqual(["tie-0", "tie-1", "tie-2", "tie-3", "tie-4"]);

    // Paging "before tie-2" must return exactly the two messages older in the
    // total order — no tie leakage into the held tail.
    const page = await jsonOf<Page>(await getMessages(conv.id, token, org.id, "tie-2"));
    expect(contents(page)).toEqual(["tie-0", "tie-1"]);
    expect(page.hasMore).toBe(false);

    const page2 = await jsonOf<Page>(await getMessages(conv.id, token, org.id, "tie-4"));
    expect(contents(page2)).toEqual(["tie-0", "tie-1", "tie-2", "tie-3"]);
  });
});

describe("GET /api/conversations/[id]/messages — cursor validation", () => {
  it("cross-conversation cursor → 400, never a silent empty hasMore:false page", async () => {
    const { org, token } = await actor();
    const convA = await thread(org.id);
    const convB = await thread(org.id);
    await seedMessages(convA.id, org.id, 3);
    await seedMessages(convB.id, org.id, 3);
    const foreign = await db.message.findFirstOrThrow({ where: { conversationId: convB.id } });

    const res = await getMessages(convA.id, token, org.id, foreign.id);
    expect(res.status).toBe(400);
    expect((await jsonOf<{ code: string }>(res)).code).toBe("VALIDATION");
  });

  it("unknown / oversized cursor ids → 400", async () => {
    const { org, token } = await actor();
    const conv = await thread(org.id);
    await seedMessages(conv.id, org.id, 3);

    // (An empty ?before= never reaches the route through the api client — it
    // only appends the param when set — so the malformed set is the two the
    // route itself must reject.)
    for (const bad of ["does-not-exist", "x".repeat(65)]) {
      const res = await getMessages(conv.id, token, org.id, bad);
      expect(res.status).toBe(400);
    }
  });
});

describe("GET /api/conversations/[id]/messages — guard matrix", () => {
  it("401 unauthenticated", async () => {
    const req = buildRequest("/api/conversations/x/messages");
    const res = await callRoute(messagesGET, req, { params: { id: "x" } });
    expect(res.status).toBe(401);
  });

  it("404 cross-org conversation (and the cursor never leaks across orgs)", async () => {
    const orgA = await actor(); // the caller
    const orgB = await actor(); // owns the thread
    const conv = await thread(orgB.org.id);
    await seedMessages(conv.id, orgB.org.id, 3);
    const anyMsg = await db.message.findFirstOrThrow({ where: { conversationId: conv.id } });

    // The foreign conversation itself is invisible to org A.
    const res = await getMessages(conv.id, orgA.token, orgA.org.id);
    expect(res.status).toBe(404);
    // ...cursor or not.
    const resCursor = await getMessages(conv.id, orgA.token, orgA.org.id, anyMsg.id);
    expect(resCursor.status).toBe(404);
  });
});
