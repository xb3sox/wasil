import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import * as z from "zod";

import { auth } from "@workspace/auth/server";
import { eq, inArray } from "@workspace/db";
import {
  agent as agentTable,
  customer,
  organization,
  user,
} from "@workspace/db/schema";
import { db } from "@workspace/db/server";

import { appRouter } from "../index";
import { AGENT_SLUG_PATTERN } from "../modules/agents/slug";

// The URL-first flow reads the site through the existing crawl endpoint.
// No outbound network in tests: the crawler is replaced with fixed pages.
vi.mock("../modules/knowledge/crawler", () => ({
  crawlWebsite: async ({ seedUrl }: { seedUrl: string }) => ({
    seedUrl,
    origin: new URL(seedUrl).origin,
    skippedCount: 1,
    pages: [
      {
        url: seedUrl,
        depth: 0,
        title: "Acme Dental | Riyadh clinic",
        textContent:
          "Acme Dental is open Sunday to Thursday from 9am to 9pm. Cleaning costs 250 SAR.",
        contentType: "text/html",
      },
      {
        url: `${seedUrl}pricing`,
        depth: 1,
        title: "Pricing",
        textContent: "Whitening starts at 900 SAR.",
        contentType: "text/html",
      },
    ],
  }),
}));

const ORIGIN = "http://localhost:3000";
const PASSWORD = "TestPassword123!";
const RUN_ID = crypto.randomUUID().slice(0, 8);
const createdOrgIds: string[] = [];
const createdUserIds: string[] = [];

async function signIn(label: string, options: { verified: boolean }) {
  const email = `create-flow-${label}-${RUN_ID}@example.com`;
  const signUp = await auth.api.signUpEmail({
    body: { email, password: PASSWORD, name: label },
  });
  createdUserIds.push(signUp.user.id);
  await db
    .update(user)
    .set({ emailVerified: true })
    .where(eq(user.id, signUp.user.id));
  const res = await appRouter.request(`${ORIGIN}/api/auth/sign-in/email`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: ORIGIN },
    body: JSON.stringify({ email, password: PASSWORD }),
  });
  if (!options.verified) {
    // Sign-in needs a verified email; flip it afterwards and skip the cookie
    // cache so the write gate reads the database row.
    await db
      .update(user)
      .set({ emailVerified: false })
      .where(eq(user.id, signUp.user.id));
  }
  const cookie = res.headers
    .getSetCookie()
    .map((entry) => entry.split(";")[0])
    .filter((entry) => !entry?.includes("session_data"))
    .join("; ");
  return { userId: signUp.user.id, cookie };
}

async function createOrg(label: string, userId: string) {
  const org = await auth.api.createOrganization({
    body: {
      name: `Create Flow ${label} ${RUN_ID}`,
      slug: `create-flow-${label}-${RUN_ID}`,
      userId,
    },
  });
  if (!org) throw new Error("Failed to create organization");
  createdOrgIds.push(org.id);
  return org.id;
}

const call = (
  cookie: string,
  path: string,
  init: { method?: string; body?: unknown } = {},
) =>
  appRouter.request(`${ORIGIN}/api/organizations${path}`, {
    method: init.method ?? "POST",
    headers: { cookie, origin: ORIGIN, "content-type": "application/json" },
    body: init.method === "GET" ? undefined : JSON.stringify(init.body ?? {}),
  });

const createdSchema = z.object({
  agent: z.object({
    id: z.string(),
    name: z.string(),
    slug: z.string(),
    suggestedPrompts: z.array(z.string()).nullable(),
  }),
  version: z.object({ systemPrompt: z.string(), refusalPhrase: z.string() }),
});

const detailSchema = z.object({
  agent: z.object({
    name: z.string(),
    suggestedPrompts: z.array(z.string()).nullable(),
  }),
  latestVersion: z.object({
    systemPrompt: z.string(),
    refusalPhrase: z.string(),
  }),
  modelConfigured: z.boolean(),
  language: z.enum(["ar", "en"]).nullable(),
});

describe("URL-first agent creation API", () => {
  let owner = { userId: "", cookie: "" };
  let outsider = { userId: "", cookie: "" };
  let unverified = { userId: "", cookie: "" };
  let orgId = "";
  let otherOrgId = "";
  let unverifiedOrgId = "";

  beforeAll(async () => {
    owner = await signIn("owner", { verified: true });
    outsider = await signIn("outsider", { verified: true });
    unverified = await signIn("unverified", { verified: false });
    orgId = await createOrg("main", owner.userId);
    otherOrgId = await createOrg("other", outsider.userId);
    unverifiedOrgId = await createOrg("unverified", unverified.userId);
  }, 30_000);

  afterAll(async () => {
    if (createdOrgIds.length > 0) {
      await db
        .delete(customer)
        .where(inArray(customer.referenceId, createdOrgIds));
      await db
        .delete(organization)
        .where(inArray(organization.id, createdOrgIds));
    }
    if (createdUserIds.length > 0) {
      await db.delete(user).where(inArray(user.id, createdUserIds));
    }
  }, 30_000);

  // The free plan allows 3 agents per workspace: start every case empty.
  beforeEach(async () => {
    await db.delete(agentTable).where(eq(agentTable.workspaceId, orgId));
  });

  const create = async (body: Record<string, unknown>) => {
    const res = await call(owner.cookie, `/${orgId}/agents`, { body });
    expect(res.status).toBe(201);
    return createdSchema.parse(await res.json());
  };

  it("generates a valid slug for Arabic-only, mixed, emoji and very long names", async () => {
    const cases: Array<[string, RegExp]> = [
      ["مساعد خدمة العملاء", /^agent-[a-z0-9]{5}$/],
      ["مساعد Acme الذكي", /^acme-[a-z0-9]{5}$/],
      ["🤖✨", /^agent-[a-z0-9]{5}$/],
      ["x".repeat(100), /^x{40}-[a-z0-9]{5}$/],
    ];
    for (const [name, expected] of cases) {
      const { agent } = await create({ name });
      expect(agent.name).toBe(name);
      expect(agent.slug).toMatch(expected);
      expect(agent.slug).toMatch(AGENT_SLUG_PATTERN);
      await db.delete(agentTable).where(eq(agentTable.id, agent.id));
    }
  });

  it("gives duplicate names distinct slugs within a workspace", async () => {
    const slugs = new Set<string>();
    for (let i = 0; i < 3; i += 1) {
      const { agent } = await create({ name: "وكيل المبيعات" });
      slugs.add(agent.slug);
    }
    expect(slugs.size).toBe(3);
  });

  it("still honours an explicit slug and rejects a duplicate one with 409", async () => {
    const slug = `explicit-${RUN_ID}`;
    const { agent } = await create({ name: "Explicit", slug });
    expect(agent.slug).toBe(slug);
    const dup = await call(owner.cookie, `/${orgId}/agents`, {
      body: { name: "Explicit again", slug },
    });
    expect(dup.status).toBe(409);
    expect(((await dup.json()) as { code: string }).code).toBe(
      "agent.slug_conflict",
    );
  });

  it("applies Arabic defaults (instructions, refusal, questions) for language ar", async () => {
    const { agent, version } = await create({
      name: "عيادة الابتسامة",
      language: "ar",
    });
    expect(version.systemPrompt).toMatch(/[؀-ۿ]/);
    expect(version.refusalPhrase).toMatch(/[؀-ۿ]/);
    expect(agent.suggestedPrompts).toHaveLength(3);
    for (const question of agent.suggestedPrompts ?? []) {
      expect(question).toMatch(/[؀-ۿ]/);
    }
  });

  it("keeps the legacy English defaults when no language is given", async () => {
    const { agent, version } = await create({ name: "Legacy" });
    expect(version.refusalPhrase).toBe(
      "I could not verify that from the available sources.",
    );
    expect(agent.suggestedPrompts).toBeNull();
  });

  it("switches language defaults on PATCH but keeps custom instructions", async () => {
    const { agent } = await create({ name: "Switcher", language: "en" });

    const toArabic = await call(owner.cookie, `/${orgId}/agents/${agent.id}`, {
      method: "PATCH",
      body: { language: "ar" },
    });
    expect(toArabic.status).toBe(200);
    const afterSwitch = detailSchema.parse(
      await (
        await call(owner.cookie, `/${orgId}/agents/${agent.id}`, {
          method: "GET",
        })
      ).json(),
    );
    expect(afterSwitch.latestVersion.systemPrompt).toMatch(/[؀-ۿ]/);
    expect(afterSwitch.latestVersion.refusalPhrase).toMatch(/[؀-ۿ]/);
    expect(afterSwitch.agent.suggestedPrompts?.[0]).toMatch(/[؀-ۿ]/);
    expect(typeof afterSwitch.modelConfigured).toBe("boolean");
    expect(afterSwitch.language).toBe("ar");

    const custom = "Only talk about our cafe menu.";
    await call(owner.cookie, `/${orgId}/agents/${agent.id}`, {
      method: "PATCH",
      body: { systemPrompt: custom },
    });
    await call(owner.cookie, `/${orgId}/agents/${agent.id}`, {
      method: "PATCH",
      body: { language: "en" },
    });
    const afterBack = detailSchema.parse(
      await (
        await call(owner.cookie, `/${orgId}/agents/${agent.id}`, {
          method: "GET",
        })
      ).json(),
    );
    expect(afterBack.latestVersion.systemPrompt).toBe(custom);
    expect(afterBack.language).toBe("en");
    expect(afterBack.latestVersion.refusalPhrase).toBe(
      "I could not verify that from the available sources.",
    );
  });

  it("keeps a deliberately empty question list when switching language", async () => {
    const { agent } = await create({ name: "No questions", language: "en" });
    await call(owner.cookie, `/${orgId}/agents/${agent.id}`, {
      method: "PATCH",
      body: { suggestedPrompts: [] },
    });
    await call(owner.cookie, `/${orgId}/agents/${agent.id}`, {
      method: "PATCH",
      body: { language: "ar" },
    });
    const after = detailSchema.parse(
      await (
        await call(owner.cookie, `/${orgId}/agents/${agent.id}`, {
          method: "GET",
        })
      ).json(),
    );
    expect(after.agent.suggestedPrompts).toEqual([]);
    expect(after.latestVersion.systemPrompt).toMatch(/[؀-ۿ]/);
  });

  it("remembers the chosen language even when nothing else changes", async () => {
    const { agent } = await create({ name: "All custom", language: "ar" });
    await call(owner.cookie, `/${orgId}/agents/${agent.id}`, {
      method: "PATCH",
      body: {
        systemPrompt: "تعليمات مخصّصة",
        refusalPhrase: "رد مخصّص",
        suggestedPrompts: [],
      },
    });
    const read = async () =>
      detailSchema.parse(
        await (
          await call(owner.cookie, `/${orgId}/agents/${agent.id}`, {
            method: "GET",
          })
        ).json(),
      );
    expect((await read()).language).toBe("ar");
    await call(owner.cookie, `/${orgId}/agents/${agent.id}`, {
      method: "PATCH",
      body: { language: "en" },
    });
    const after = await read();
    expect(after.language).toBe("en");
    expect(after.latestVersion.systemPrompt).toBe("تعليمات مخصّصة");
  });

  it("applies a conditional rename only while the name is unchanged", async () => {
    const { agent } = await create({ name: "acme.example", language: "en" });
    const url = `/${orgId}/agents/${agent.id}`;
    await call(owner.cookie, url, {
      method: "PATCH",
      body: { name: "Acme Dental", ifNameEquals: "acme.example" },
    });
    await call(owner.cookie, url, { method: "PATCH", body: { name: "Mine" } });
    await call(owner.cookie, url, {
      method: "PATCH",
      body: { name: "Acme Dental", ifNameEquals: "acme.example" },
    });
    const after = detailSchema.parse(
      await (await call(owner.cookie, url, { method: "GET" })).json(),
    );
    expect(after.agent.name).toBe("Mine");
  });

  it("reads the website through the crawl endpoint and returns the site title", async () => {
    const { agent } = await create({ name: "acme.example", language: "en" });
    const res = await call(
      owner.cookie,
      `/${orgId}/agents/${agent.id}/sources/crawl`,
      { body: { url: "https://acme.example/" } },
    );
    expect(res.status).toBe(201);
    const body = z
      .object({
        pagesCount: z.number(),
        skippedCount: z.number(),
        siteTitle: z.string().nullable(),
        status: z.string(),
      })
      .parse(await res.json());
    expect(body).toMatchObject({
      pagesCount: 2,
      skippedCount: 1,
      siteTitle: "Acme Dental | Riyadh clinic",
      status: "ready",
    });

    const sources = z
      .object({
        sources: z.array(
          z.object({
            type: z.string(),
            status: z.string(),
            metadata: z.object({ pagesCount: z.number() }).passthrough(),
          }),
        ),
      })
      .parse(
        await (
          await call(owner.cookie, `/${orgId}/agents/${agent.id}/sources`, {
            method: "GET",
          })
        ).json(),
      );
    expect(sources.sources[0]).toMatchObject({
      type: "url",
      status: "ready",
      metadata: { pagesCount: 2 },
    });
  });

  it("isolates tenants: outsiders cannot create, read, rename or crawl", async () => {
    const { agent } = await create({ name: "Private", language: "en" });

    const createInOtherOrg = await call(outsider.cookie, `/${orgId}/agents`, {
      body: { name: "Intruder" },
    });
    expect(createInOtherOrg.status).toBe(403);

    const read = await call(outsider.cookie, `/${orgId}/agents/${agent.id}`, {
      method: "GET",
    });
    expect(read.status).toBe(403);

    const rename = await call(outsider.cookie, `/${orgId}/agents/${agent.id}`, {
      method: "PATCH",
      body: { name: "Hijacked", language: "ar" },
    });
    expect(rename.status).toBe(403);

    // Own workspace in the URL, someone else's agent id: not found.
    const crossAgent = await call(
      outsider.cookie,
      `/${otherOrgId}/agents/${agent.id}`,
      { method: "PATCH", body: { language: "ar" } },
    );
    expect(crossAgent.status).toBe(404);

    const crawl = await call(
      outsider.cookie,
      `/${orgId}/agents/${agent.id}/sources/crawl`,
      { body: { url: "https://acme.example/" } },
    );
    expect(crawl.status).toBe(403);
  });

  it("blocks unverified users from creating agents in their own workspace", async () => {
    const res = await call(unverified.cookie, `/${unverifiedOrgId}/agents`, {
      body: { name: "مساعد", language: "ar" },
    });
    expect(res.status).toBe(403);
    expect(((await res.json()) as { code: string }).code).toBe(
      "error.forbidden",
    );
  });
});
