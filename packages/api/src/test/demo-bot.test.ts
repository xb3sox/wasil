import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from "vitest";

import { auth } from "@workspace/auth/server";
import { and, eq, inArray } from "@workspace/db";
import {
  agent,
  aiCostEvent,
  auditEvent,
  contact,
  conversation,
  dataSource,
  demoBot,
  documentChunk,
  ingestionJob,
  member,
  organization,
  user,
} from "@workspace/db/schema";
import { db } from "@workspace/db/server";
import { generateId } from "@workspace/shared/utils";

import { appRouter } from "../index";
import {
  memoryRateLimitStore,
  resetRateLimiterStore,
  setRateLimitStoreForTest,
  setTrustedProxyProviderForTest,
} from "../modules/abuse/rate-limiter";
import { resolveWorkspaceEntitlements } from "../modules/billing/entitlements";
import {
  DEMO_CHAT_TURNS_PER_BOT_PER_DAY,
  DEMO_CHAT_TURNS_PER_IP_PER_HOUR,
  DEMO_CREATE_DOMAIN_LIMIT_PER_DAY,
  DEMO_CREATE_IP_LIMIT_PER_HOUR,
  DEMO_TTL_MS,
  DEMO_WORKSPACE_ENTITLEMENTS,
  DEMO_WORKSPACE_ID,
  DEMO_WORKSPACE_SLUG,
} from "../modules/demo/config";
import { deleteExpiredDemoBots } from "../modules/demo/retention";
import {
  claimDemoBot,
  claimDemoBotForUser,
  consumeDemoChatTurn,
  countDemoFunnel,
  createPublicDemoBot,
  createSalesDemoBots,
  getDemoBotStatus,
  listClaimTargets,
} from "../modules/demo/service";
import { crawlWebsite, isStorePolicyUrl } from "../modules/knowledge/crawler";

import type { LookupAddress } from "node:dns";

/**
 * Issue #580: demo bot from a store URL. Creation (SSRF guard, abuse
 * limits), the public status, the chat caps, the claim flow and expiry.
 * DNS is faked; nothing is crawled, embedded or answered by a model.
 */

const ORIGIN = "http://localhost:3000";
const RUN_ID = crypto.randomUUID().slice(0, 8);
const PUBLIC_DNS = {
  resolveDns: async (): Promise<LookupAddress[]> => [
    { address: "93.184.216.34", family: 4 },
  ],
};
const PRIVATE_DNS = {
  resolveDns: async (): Promise<LookupAddress[]> => [
    { address: "10.0.0.5", family: 4 },
  ],
};

const userIds: string[] = [];
const orgIds: string[] = [];
const tokens: string[] = [];
let ipCounter = 0;

/** A fresh client IP per call unless one is given. */
const from = (ip = `198.51.100.${(ipCounter += 1) % 250}`) =>
  new Headers({ "x-forwarded-for": ip });

const storeHost = (label: string) => `${label}-${RUN_ID}.example.com`;

const createDemo = async (
  label: string,
  options: { headers?: Headers; now?: Date } = {},
) => {
  const created = await createPublicDemoBot(
    {
      storeUrl: storeHost(label),
      locale: "ar",
      headers: options.headers ?? from(),
    },
    { deps: PUBLIC_DNS, now: options.now },
  );
  tokens.push(created.token);
  return created;
};

const findDemo = async (token: string) => {
  const [row] = await db.select().from(demoBot).where(eq(demoBot.token, token));
  if (!row) throw new Error("demo not found");
  return row;
};

const markReady = async (agentId: string) => {
  await db
    .update(dataSource)
    .set({ status: "ready" })
    .where(eq(dataSource.agentId, agentId));
};

async function createUser(label: string) {
  const signUp = await auth.api.signUpEmail({
    body: {
      email: `demo-${label}-${RUN_ID}@example.com`,
      password: "TestPassword123!",
      name: label,
    },
  });
  userIds.push(signUp.user.id);
  await db
    .update(user)
    .set({ emailVerified: true })
    .where(eq(user.id, signUp.user.id));
  return signUp.user.id;
}

/** The user's session cookie, as the browser would send it. */
async function signIn(label: string) {
  const res = await appRouter.request(`${ORIGIN}/api/auth/sign-in/email`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: ORIGIN },
    body: JSON.stringify({
      email: `demo-${label}-${RUN_ID}@example.com`,
      password: "TestPassword123!",
    }),
  });
  const cookie = res.headers
    .getSetCookie()
    .map((entry) => entry.split(";")[0])
    .join("; ");
  return new Headers({ cookie, origin: ORIGIN });
}

async function createWorkspace(label: string, ownerId: string) {
  const org = await auth.api.createOrganization({
    body: {
      name: `Demo ${label} ${RUN_ID}`,
      slug: `demo-${label}-${RUN_ID}`,
      userId: ownerId,
    },
  });
  if (!org) throw new Error("workspace not created");
  orgIds.push(org.id);
  return org.id;
}

/** A stranger's chat with the demo, with a contact. */
async function seedVisitorChat(agentId: string) {
  const [person] = await db
    .insert(contact)
    .values({
      workspaceId: DEMO_WORKSPACE_ID,
      email: `visitor-${RUN_ID}@example.com`,
      visitorId: `vis-${RUN_ID}`,
    })
    .returning();
  const [chat] = await db
    .insert(conversation)
    .values({
      workspaceId: DEMO_WORKSPACE_ID,
      agentId,
      visitorId: `vis-${RUN_ID}`,
      channel: "hosted",
      contactId: person!.id,
    })
    .returning();
  return { contactId: person!.id, conversationId: chat!.id };
}

beforeEach(() => {
  resetRateLimiterStore();
  setRateLimitStoreForTest(memoryRateLimitStore);
  setTrustedProxyProviderForTest("forwarded");
});

afterEach(() => {
  setRateLimitStoreForTest(null);
  setTrustedProxyProviderForTest(null);
  resetRateLimiterStore();
});

afterAll(async () => {
  const rows = tokens.length
    ? await db
        .select({ agentId: demoBot.agentId })
        .from(demoBot)
        .where(inArray(demoBot.token, tokens))
    : [];
  const agentIds = rows.flatMap((row) => (row.agentId ? [row.agentId] : []));
  if (agentIds.length)
    await db.delete(agent).where(inArray(agent.id, agentIds));
  if (tokens.length)
    await db.delete(demoBot).where(inArray(demoBot.token, tokens));
  if (orgIds.length) {
    await db.delete(organization).where(inArray(organization.id, orgIds));
  }
  if (userIds.length) await db.delete(user).where(inArray(user.id, userIds));
});

describe("demo creation", () => {
  it("creates an Arabic agent in the demo workspace with a queued, focused crawl", async () => {
    const now = new Date();
    const created = await createDemo("create", { now });
    const demo = await findDemo(created.token);

    expect(created.storeUrl).toBe(`https://${storeHost("create")}/`);
    expect(demo.domain).toBe(storeHost("create"));
    expect(demo.origin).toBe("public");
    expect(demo.expiresAt.getTime()).toBe(now.getTime() + DEMO_TTL_MS);

    const [bot] = await db
      .select()
      .from(agent)
      .where(eq(agent.id, demo.agentId!));
    expect(bot).toMatchObject({
      workspaceId: DEMO_WORKSPACE_ID,
      status: "active",
      branding: { language: "ar" },
    });

    const [source] = await db
      .select()
      .from(dataSource)
      .where(eq(dataSource.agentId, demo.agentId!));
    expect(source?.type).toBe("url");
    expect(source?.metadata).toMatchObject({
      focus: "store_policies",
      maxDepth: 1,
      maxPages: 10,
    });
    const jobs = await db
      .select()
      .from(ingestionJob)
      .where(eq(ingestionJob.sourceId, source!.id));
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({ type: "crawl", status: "queued" });
  });

  it("refuses private and malformed addresses (SSRF guard) and stores nothing", async () => {
    await expect(
      createPublicDemoBot(
        { storeUrl: storeHost("private"), locale: "ar", headers: from() },
        { deps: PRIVATE_DNS },
      ),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      createPublicDemoBot(
        { storeUrl: "ftp://files.example.com", locale: "ar", headers: from() },
        { deps: PUBLIC_DNS },
      ),
    ).rejects.toThrow("Only http and https addresses");
    const rows = await db
      .select()
      .from(demoBot)
      .where(eq(demoBot.domain, storeHost("private")));
    expect(rows).toEqual([]);
  });

  it("limits demos per client IP", async () => {
    const ip = "203.0.113.40";
    for (let i = 0; i < DEMO_CREATE_IP_LIMIT_PER_HOUR; i++) {
      await createDemo(`ip-${i}`, { headers: from(ip) });
    }
    await expect(
      createDemo("ip-over", { headers: from(ip) }),
    ).rejects.toMatchObject({
      status: 429,
      code: "demo.rate_limited",
    });
    // Another IP is not affected.
    await expect(createDemo("ip-other")).resolves.toBeTruthy();
  });

  it("limits demos per store domain, whatever the IP", async () => {
    for (let i = 0; i < DEMO_CREATE_DOMAIN_LIMIT_PER_DAY; i++) {
      await createDemo("same-domain");
    }
    await expect(createDemo("same-domain")).rejects.toMatchObject({
      status: 429,
    });
    // "www." is the same store.
    await expect(
      createPublicDemoBot(
        {
          storeUrl: `www.${storeHost("same-domain")}`,
          locale: "ar",
          headers: from(),
        },
        { deps: PUBLIC_DNS },
      ),
    ).rejects.toMatchObject({ status: 429 });
  });

  it("sales mode builds demos for a list, reporting bad addresses", async () => {
    const adminId = await createUser("sales");
    const results = await createSalesDemoBots(
      {
        urls: [storeHost("sales-a"), "not a url", storeHost("sales-b")],
        locale: "ar",
        userId: adminId,
      },
      { deps: PUBLIC_DNS },
    );
    tokens.push(...results.flatMap((r) => (r.token ? [r.token] : [])));
    expect(results.map((r) => r.error)).toEqual([
      null,
      "demo.invalid_url",
      null,
    ]);
    const demo = await findDemo(results[0]!.token!);
    expect(demo).toMatchObject({ origin: "sales", createdBy: adminId });
  });

  it("gives the demo workspace its own capped limits", async () => {
    const { limits } = await resolveWorkspaceEntitlements(DEMO_WORKSPACE_ID);
    expect(limits).toEqual(DEMO_WORKSPACE_ENTITLEMENTS);
    expect(limits.allowTools).toBe(false);
    expect(limits.maxMonthlyWebLookups).toBe(0);
  });
});

describe("demo status", () => {
  it("shows reading, then the chat once a source is ready, then expiry", async () => {
    const created = await createDemo("status");
    const demo = await findDemo(created.token);

    const reading = await getDemoBotStatus(created.token);
    expect(reading).toMatchObject({ status: "indexing", agent: null });

    await markReady(demo.agentId!);
    const ready = await getDemoBotStatus(created.token);
    expect(ready.status).toBe("ready");
    expect(ready.agent?.workspaceSlug).toBe(DEMO_WORKSPACE_SLUG);

    const later = new Date(Date.now() + DEMO_TTL_MS + 1000);
    expect((await getDemoBotStatus(created.token, later)).status).toBe(
      "expired",
    );
  });

  it("answers 404 for an unknown token on the public route", async () => {
    const res = await appRouter.request(`${ORIGIN}/api/demo/nope-${RUN_ID}`);
    expect(res.status).toBe(404);
  });
});

describe("demo chat caps", () => {
  it("caps turns per client IP and per bot, and records the first chat", async () => {
    const created = await createDemo("chat");
    const { agentId } = await findDemo(created.token);
    const now = new Date();

    for (let i = 0; i < DEMO_CHAT_TURNS_PER_IP_PER_HOUR; i++) {
      await consumeDemoChatTurn({
        agentId: agentId!,
        clientIp: "203.0.113.50",
        now,
      });
    }
    await expect(
      consumeDemoChatTurn({ agentId: agentId!, clientIp: "203.0.113.50", now }),
    ).rejects.toMatchObject({ status: 429 });

    const left =
      DEMO_CHAT_TURNS_PER_BOT_PER_DAY - DEMO_CHAT_TURNS_PER_IP_PER_HOUR;
    for (let i = 0; i < left; i++) {
      await consumeDemoChatTurn({
        agentId: agentId!,
        clientIp: "203.0.113.51",
        now,
      });
    }
    await expect(
      consumeDemoChatTurn({ agentId: agentId!, clientIp: "203.0.113.52", now }),
    ).rejects.toMatchObject({ status: 429 });

    const demo = await findDemo(created.token);
    expect(demo.firstChattedAt).toEqual(now);
  });

  it("refuses the public chat of an expired demo before any model call", async () => {
    const created = await createDemo("chat-expired");
    const { agentId } = await findDemo(created.token);
    await db
      .update(demoBot)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(demoBot.token, created.token));

    const res = await appRouter.request(
      `${ORIGIN}/api/widget/${agentId}/chat/stream`,
      {
        method: "POST",
        headers: { "content-type": "application/json", origin: ORIGIN },
        body: JSON.stringify({
          channel: "hosted",
          messages: [
            { role: "user", parts: [{ type: "text", text: "مرحبا" }] },
          ],
        }),
      },
    );
    expect(res.status).toBe(410);
  });
});

describe("claim", () => {
  let ownerId = "";
  let workspaceId = "";

  beforeAll(async () => {
    ownerId = await createUser("owner");
    workspaceId = await createWorkspace("owner", ownerId);
  });

  it("moves the agent and its knowledge into the workspace, without the demo's chats", async () => {
    const created = await createDemo("claim");
    const { agentId } = await findDemo(created.token);
    await markReady(agentId!);
    const [source] = await db
      .select({ id: dataSource.id })
      .from(dataSource)
      .where(eq(dataSource.agentId, agentId!));
    await db.insert(documentChunk).values({
      sourceId: source!.id,
      workspaceId: DEMO_WORKSPACE_ID,
      agentId: agentId!,
      chunkIndex: 0,
      content: "الشحن خلال 3 أيام عمل",
      tokenCount: 5,
      embedding: Array.from({ length: 1536 }, () => 0.01),
    });
    const visitor = await seedVisitorChat(agentId!);
    const now = new Date();

    const result = await claimDemoBot({
      token: created.token,
      userId: ownerId,
      workspaceId,
      now,
    });
    expect(result).toEqual({ workspaceId, agentId });

    const [moved] = await db.select().from(agent).where(eq(agent.id, agentId!));
    expect(moved?.workspaceId).toBe(workspaceId);
    for (const table of [dataSource, documentChunk, ingestionJob]) {
      const rows = await db
        .select({ workspaceId: table.workspaceId })
        .from(table)
        .where(
          table === ingestionJob
            ? eq(ingestionJob.sourceId, source!.id)
            : eq(table.agentId, agentId!),
        );
      expect(rows.length).toBeGreaterThan(0);
      expect(rows.every((row) => row.workspaceId === workspaceId)).toBe(true);
    }
    expect(
      await db
        .select()
        .from(conversation)
        .where(eq(conversation.id, visitor.conversationId)),
    ).toEqual([]);
    expect(
      await db.select().from(contact).where(eq(contact.id, visitor.contactId)),
    ).toEqual([]);

    const demo = await findDemo(created.token);
    expect(demo).toMatchObject({ claimedAt: now, claimedBy: ownerId });
    const audit = await db
      .select()
      .from(auditEvent)
      .where(
        and(
          eq(auditEvent.workspaceId, workspaceId),
          eq(auditEvent.action, "agent.demo_claimed"),
        ),
      );
    expect(audit).toHaveLength(1);
    expect((await getDemoBotStatus(created.token)).status).toBe("claimed");

    // Claimed once only.
    await expect(
      claimDemoBot({ token: created.token, userId: ownerId, workspaceId }),
    ).rejects.toMatchObject({ status: 409 });
    // The demo chat no longer applies to it.
    await expect(
      consumeDemoChatTurn({ agentId: agentId!, clientIp: null }),
    ).resolves.toBeUndefined();
  });

  it("refuses a member who is not an owner or admin, an outsider and the demo workspace", async () => {
    const created = await createDemo("claim-forbidden");
    const memberId = await createUser("member");
    await db.insert(member).values({
      id: generateId(),
      organizationId: workspaceId,
      userId: memberId,
      role: "member",
      createdAt: new Date(),
    });
    const outsiderId = await createUser("outsider");

    for (const [userId, target] of [
      [memberId, workspaceId],
      [outsiderId, workspaceId],
      [ownerId, DEMO_WORKSPACE_ID],
    ] as const) {
      await expect(
        claimDemoBot({ token: created.token, userId, workspaceId: target }),
      ).rejects.toMatchObject({ status: 403 });
    }
    expect((await findDemo(created.token)).claimedAt).toBeNull();
  });

  it("lists the workspaces the user may claim into, and claims into a new one", async () => {
    const created = await createDemo("claim-new");
    const { agentId } = await findDemo(created.token);
    const targets = await listClaimTargets(ownerId);
    expect(targets.map((target) => target.id)).toContain(workspaceId);
    expect(targets.map((target) => target.id)).not.toContain(DEMO_WORKSPACE_ID);

    const result = await claimDemoBotForUser({
      token: created.token,
      userId: ownerId,
      workspaceId: null,
      headers: await signIn("owner"),
    });
    orgIds.push(result.workspaceId);
    expect(result.agentId).toBe(agentId);
    expect(result.workspaceId).not.toBe(workspaceId);
    const [created2] = await db
      .select({ name: organization.name, slug: organization.slug })
      .from(organization)
      .where(eq(organization.id, result.workspaceId));
    expect(created2).toEqual({
      name: storeHost("claim-new"),
      slug: result.workspaceSlug,
    });
    expect(await listClaimTargets(ownerId)).toHaveLength(targets.length + 1);
  });

  it("refuses an expired demo and an unknown token", async () => {
    const created = await createDemo("claim-expired");
    await expect(
      claimDemoBot({
        token: created.token,
        userId: ownerId,
        workspaceId,
        now: new Date(Date.now() + DEMO_TTL_MS + 1000),
      }),
    ).rejects.toMatchObject({ status: 410 });
    await expect(
      claimDemoBot({ token: `nope-${RUN_ID}`, userId: ownerId, workspaceId }),
    ).rejects.toMatchObject({ status: 404 });
  });
});

describe("expiry", () => {
  it("deletes unclaimed demos after 14 days, keeping the funnel row and cost records", async () => {
    const since = new Date();
    const expired = await createDemo("expire");
    const kept = await createDemo("expire-fresh");
    const { agentId } = await findDemo(expired.token);
    const visitor = await seedVisitorChat(agentId!);
    const [cost] = await db
      .insert(aiCostEvent)
      .values({
        workspaceId: DEMO_WORKSPACE_ID,
        agentId: agentId!,
        model: "test-model",
        promptTokens: 1,
        completionTokens: 1,
        estimatedCostUsd: "0.0001",
      })
      .returning();
    await db
      .update(demoBot)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(demoBot.token, expired.token));

    expect(await deleteExpiredDemoBots()).toBeGreaterThanOrEqual(1);

    expect(await db.select().from(agent).where(eq(agent.id, agentId!))).toEqual(
      [],
    );
    expect((await findDemo(expired.token)).agentId).toBeNull();
    expect((await findDemo(kept.token)).agentId).not.toBeNull();
    expect(
      await db.select().from(contact).where(eq(contact.id, visitor.contactId)),
    ).toEqual([]);
    const [keptCost] = await db
      .select()
      .from(aiCostEvent)
      .where(eq(aiCostEvent.id, cost!.id));
    expect(keptCost?.agentId).toBeNull();
    await db.delete(aiCostEvent).where(eq(aiCostEvent.id, cost!.id));

    const funnel = await countDemoFunnel(since);
    expect(funnel.created).toBeGreaterThanOrEqual(2);
  });
});

describe("store policy crawl", () => {
  it("matches FAQ, shipping and returns paths, in English and Arabic", () => {
    expect(isStorePolicyUrl("https://s.example.com/pages/shipping")).toBe(true);
    expect(isStorePolicyUrl("https://s.example.com/faq")).toBe(true);
    expect(
      isStorePolicyUrl(
        `https://s.example.com/${encodeURIComponent("سياسة-الاسترجاع")}/page-1`,
      ),
    ).toBe(true);
    expect(isStorePolicyUrl("https://s.example.com/products/shoe")).toBe(false);
  });

  it("reads policy pages before other pages when prioritized", async () => {
    // A store home lists many products before its footer policy links.
    const products = Array.from({ length: 40 }, (_, i) => `/products/${i}`);
    const links = [...products, "/returns", "/faq"]
      .map((path) => `<a href="${path}">x</a>`)
      .join("");
    const result = await crawlWebsite(
      {
        seedUrl: "https://shop.example.org/",
        maxDepth: 1,
        maxPages: 3,
        prioritize: isStorePolicyUrl,
      },
      {
        resolveDns: PUBLIC_DNS.resolveDns,
        requestImpl: async (req) => ({
          status: 200,
          headers: { "content-type": "text/html" },
          bodyBuffer: Buffer.from(
            req.url.pathname === "/"
              ? `<html><body><p>Home</p>${links}</body></html>`
              : `<html><body><p>Page ${req.url.pathname}</p></body></html>`,
          ),
        }),
      },
    );
    expect(result.pages.map((page) => new URL(page.url).pathname)).toEqual([
      "/",
      "/returns",
      "/faq",
    ]);
  });
});
