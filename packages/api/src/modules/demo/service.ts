import { createHash, randomBytes } from "node:crypto";
import * as z from "zod";

import { auth } from "@workspace/auth/server";
import { and, count, desc, eq, gte, inArray, or, sql } from "@workspace/db";
import {
  agent,
  agentVersion,
  dataSource,
  demoBot,
  documentChunk,
  ingestionJob,
  member,
  organization,
} from "@workspace/db/schema";
import { db } from "@workspace/db/server";
import { getTranslation } from "@workspace/i18n/server";
import { HttpStatusCode } from "@workspace/shared/constants";
import { generateId, HttpException } from "@workspace/shared/utils";

import { consumeDemoBotLimit } from "../../lib/contact-rate-limit";
import {
  checkAndConsumeRateLimits,
  rateLimitIpKey,
  throwRateLimitExceeded,
} from "../abuse/rate-limiter";
import { getAgentLanguageDefaults } from "../agents/defaults";
import {
  buildAgentSlug,
  insertWithGeneratedSlug,
  randomSlugSuffix,
} from "../agents/slug";
import { recordAuditEvent } from "../audit/service";
import { assertWorkspaceAgentQuota } from "../billing/entitlements";
import { resolveCrawlSeed, STORE_POLICIES_FOCUS } from "../knowledge/crawler";
import { insertActiveSourceJob } from "../knowledge/schedule";
import {
  DEMO_CHAT_TURNS_GLOBAL_PER_HOUR,
  DEMO_CHAT_TURNS_PER_BOT_PER_DAY,
  DEMO_CHAT_TURNS_PER_IP_PER_HOUR,
  DEMO_CRAWL_MAX_DEPTH,
  DEMO_CRAWL_MAX_PAGES,
  DEMO_SALES_BATCH_MAX,
  DEMO_TTL_MS,
  DEMO_WORKSPACE_ID,
  DEMO_WORKSPACE_NAME,
  DEMO_WORKSPACE_SLUG,
  isDemoWorkspace,
} from "./config";
import { purgeDemoVisitorData } from "./retention";

import type { SafeHttpDeps } from "../core/safe-http";

/**
 * Demo bot from a store URL (issue #580): a visitor (or an admin, in sales
 * mode) pastes a store URL; an Arabic agent in the shared demo workspace
 * reads the store's FAQ, shipping and returns pages and answers with cited
 * sources on a link that works for 14 days. "Claim this bot" moves the agent
 * and its knowledge into the claimer's workspace.
 */

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

export type DemoOrigin = "public" | "sales";

export type DemoStatus =
  | "indexing"
  | "ready"
  | "failed"
  | "expired"
  | "claimed";

type DnsDeps = Pick<SafeHttpDeps, "resolveDns">;

/** A store address as typed: a scheme is optional ("mystore.com"). */
export const demoStoreUrlSchema = z
  .string()
  .trim()
  .min(3)
  .max(2048)
  .transform((value) =>
    /^[a-z][a-z0-9+.-]*:\/\//i.test(value) ? value : `https://${value}`,
  )
  .pipe(z.string().url())
  .refine((value) => /^https?:\/\//i.test(value), {
    message: "Only http and https addresses",
  });

export const createDemoBotSchema = z.object({
  storeUrl: demoStoreUrlSchema,
});

export const createSalesDemoBotsSchema = z.object({
  urls: z.array(z.string()).min(1).max(DEMO_SALES_BATCH_MAX),
  locale: z.enum(["ar", "en"]).default("ar"),
});

/** The store's host, lowercase and without "www.", for the domain limit. */
export const demoDomain = (storeUrl: string) =>
  new URL(storeUrl).hostname.toLowerCase().replace(/^www\./, "");

let demoWorkspaceReady = false;

/** Creates the shared demo workspace (no members) on first use. */
export const ensureDemoWorkspace = async () => {
  if (demoWorkspaceReady) return;
  await db
    .insert(organization)
    .values({
      id: DEMO_WORKSPACE_ID,
      name: DEMO_WORKSPACE_NAME,
      slug: DEMO_WORKSPACE_SLUG,
      createdAt: new Date(),
    })
    .onConflictDoNothing();
  const [row] = await db
    .select({ id: organization.id })
    .from(organization)
    .where(
      and(
        eq(organization.id, DEMO_WORKSPACE_ID),
        eq(organization.slug, DEMO_WORKSPACE_SLUG),
      ),
    );
  if (!row) {
    throw new HttpException(HttpStatusCode.SERVICE_UNAVAILABLE, {
      code: "demo.unavailable",
      message: "The demo workspace could not be created",
    });
  }
  demoWorkspaceReady = true;
};

interface CreateDemoInput {
  storeUrl: string;
  locale: string;
  origin: DemoOrigin;
  createdBy?: string | null;
}

/**
 * Creates the demo agent, its website source and the queued reading. The
 * address is checked against the SSRF guard first (the worker checks every
 * page again). Returns the link token.
 */
const createDemoBot = async (
  input: CreateDemoInput,
  { now = new Date(), deps = {} }: { now?: Date; deps?: DnsDeps } = {},
) => {
  const seed = await resolveCrawlSeed(input.storeUrl, deps);
  const domain = demoDomain(seed.seedUrl);
  await ensureDemoWorkspace();

  const defaults = await getAgentLanguageDefaults("ar");
  const { t } = await getTranslation({ locale: "ar", ns: "marketing" });
  const token = randomBytes(24).toString("base64url");
  const expiresAt = new Date(now.getTime() + DEMO_TTL_MS);

  // A longer suffix: the hosted chat link of a demo is not guessable.
  await insertWithGeneratedSlug(
    domain,
    (slug) =>
      db.transaction(async (tx) => {
        const agentId = generateId();
        await tx.insert(agent).values({
          id: agentId,
          workspaceId: DEMO_WORKSPACE_ID,
          name: domain,
          slug,
          status: "active",
          branding: { language: "ar" },
          suggestedPrompts: [
            t("demo.prompts.shipping"),
            t("demo.prompts.returns"),
            t("demo.prompts.payment"),
          ],
        });
        await tx.insert(agentVersion).values({
          agentId,
          versionNumber: 1,
          systemPrompt: defaults.systemPrompt,
          refusalPhrase: defaults.refusalPhrase,
          createdBy: input.createdBy ?? null,
        });

        const sourceId = generateId();
        const contentHash = createHash("sha256")
          .update(`${DEMO_WORKSPACE_ID}:${sourceId}:${seed.seedUrl}`)
          .digest("hex");
        await tx.insert(dataSource).values({
          id: sourceId,
          workspaceId: DEMO_WORKSPACE_ID,
          agentId,
          type: "url",
          name: seed.seedUrl.slice(0, 255),
          status: "pending",
          contentHash,
          metadata: {
            contentType: "text/markdown",
            seedUrl: seed.seedUrl,
            requestUrl: input.storeUrl,
            origin: seed.origin,
            maxDepth: DEMO_CRAWL_MAX_DEPTH,
            maxPages: DEMO_CRAWL_MAX_PAGES,
            focus: STORE_POLICIES_FOCUS,
          },
        });
        await insertActiveSourceJob(tx, {
          workspaceId: DEMO_WORKSPACE_ID,
          sourceId,
          type: "crawl",
          payload: null,
          idempotencyKey: `${sourceId}:${contentHash}`,
        });

        await tx.insert(demoBot).values({
          token,
          agentId,
          storeUrl: seed.seedUrl,
          domain,
          origin: input.origin,
          createdBy: input.createdBy ?? null,
          locale: input.locale,
          expiresAt,
          createdAt: now,
        });
      }),
    () => `${randomSlugSuffix()}${randomSlugSuffix()}`,
  );

  return { token, expiresAt, storeUrl: seed.seedUrl, domain };
};

/**
 * The public form: limited per client IP, per store domain and in total
 * before any DNS lookup or crawl. A refused request is a 429.
 */
export const createPublicDemoBot = async (
  input: { storeUrl: string; locale: string; headers: Headers },
  options: { now?: Date; deps?: DnsDeps } = {},
) => {
  const { storeUrl } = createDemoBotSchema.parse(input);
  const now = options.now ?? new Date();
  if (
    !(await consumeDemoBotLimit(
      input.headers,
      demoDomain(storeUrl),
      now.getTime(),
    ))
  ) {
    throw new HttpException(HttpStatusCode.TOO_MANY_REQUESTS, {
      code: "demo.rate_limited",
      message: "Too many demo bots; try again later",
    });
  }
  return createDemoBot(
    { storeUrl, locale: input.locale, origin: "public" },
    { ...options, now },
  );
};

/**
 * Sales mode: an admin turns a list of store URLs into demo links. No
 * public limits (admin only); each address still passes the SSRF guard.
 * One failing address does not stop the others.
 */
export const createSalesDemoBots = async (
  input: { urls: string[]; locale: string; userId: string },
  options: { now?: Date; deps?: DnsDeps } = {},
) => {
  const results: {
    url: string;
    token: string | null;
    error: string | null;
  }[] = [];
  for (const raw of input.urls) {
    const url = raw.trim();
    if (!url) continue;
    const parsed = demoStoreUrlSchema.safeParse(url);
    if (!parsed.success) {
      results.push({ url, token: null, error: "demo.invalid_url" });
      continue;
    }
    try {
      const created = await createDemoBot(
        {
          storeUrl: parsed.data,
          locale: input.locale,
          origin: "sales",
          createdBy: input.userId,
        },
        options,
      );
      results.push({ url, token: created.token, error: null });
    } catch (error) {
      const code =
        error instanceof HttpException
          ? (error.code ?? "error.general")
          : "error.general";
      results.push({ url, token: null, error: code });
    }
  }
  return results;
};

const findDemo = async (token: string) => {
  if (!token || token.length > 128) return null;
  const [row] = await db
    .select()
    .from(demoBot)
    .where(eq(demoBot.token, token))
    .limit(1);
  return row ?? null;
};

const notFound = () =>
  new HttpException(HttpStatusCode.NOT_FOUND, {
    code: "demo.not_found",
    message: "Demo not found",
  });

const sourceStatus = (statuses: string[]): DemoStatus => {
  if (statuses.includes("ready")) return "ready";
  if (statuses.length > 0 && statuses.every((s) => s === "failed")) {
    return "failed";
  }
  return "indexing";
};

/** What the public demo page shows: progress, then the chat. */
export const getDemoBotStatus = async (token: string, now = new Date()) => {
  const row = await findDemo(token);
  if (!row) throw notFound();

  const base = {
    storeUrl: row.storeUrl,
    domain: row.domain,
    expiresAt: row.expiresAt.toISOString(),
    agent: null as { name: string; slug: string; workspaceSlug: string } | null,
  };
  if (row.claimedAt) return { ...base, status: "claimed" as DemoStatus };
  if (!row.agentId || row.expiresAt <= now) {
    return { ...base, status: "expired" as DemoStatus };
  }

  const [found] = await db
    .select({ name: agent.name, slug: agent.slug })
    .from(agent)
    .where(
      and(eq(agent.id, row.agentId), eq(agent.workspaceId, DEMO_WORKSPACE_ID)),
    );
  if (!found) return { ...base, status: "expired" as DemoStatus };

  const sources = await db
    .select({ status: dataSource.status })
    .from(dataSource)
    .where(eq(dataSource.agentId, row.agentId));
  const status = sourceStatus(sources.map((s) => s.status));
  return {
    ...base,
    status,
    agent:
      status === "ready"
        ? { ...found, workspaceSlug: DEMO_WORKSPACE_SLUG }
        : null,
  };
};

/**
 * One visitor turn with a demo agent (called by the public chat for agents
 * of the demo workspace): refused once the demo expired, limited per bot,
 * per client IP and in total. Records the first chat (funnel event).
 */
export const consumeDemoChatTurn = async ({
  agentId,
  clientIp,
  now = new Date(),
}: {
  agentId: string;
  clientIp: string | null;
  now?: Date;
}) => {
  const [row] = await db
    .select({
      id: demoBot.id,
      expiresAt: demoBot.expiresAt,
      firstChattedAt: demoBot.firstChattedAt,
    })
    .from(demoBot)
    .where(eq(demoBot.agentId, agentId))
    .limit(1);
  if (!row || row.expiresAt <= now) {
    throw new HttpException(HttpStatusCode.GONE, {
      code: "demo.expired",
      message: "This demo has expired",
    });
  }

  const ipKey = rateLimitIpKey(clientIp);
  const outcome = await checkAndConsumeRateLimits(
    [
      {
        scope: "session",
        key: `demo-chat:bot:${agentId}`,
        limit: DEMO_CHAT_TURNS_PER_BOT_PER_DAY,
        windowMs: DAY_MS,
      },
      {
        scope: "workspace",
        key: "demo-chat:all",
        limit: DEMO_CHAT_TURNS_GLOBAL_PER_HOUR,
        windowMs: HOUR_MS,
      },
      ...(ipKey
        ? [
            {
              scope: "ip" as const,
              key: `demo-chat:${ipKey}`,
              limit: DEMO_CHAT_TURNS_PER_IP_PER_HOUR,
              windowMs: HOUR_MS,
            },
          ]
        : []),
    ],
    now.getTime(),
    "closed",
  );
  if (!outcome.allowed && outcome.exceeded) {
    throwRateLimitExceeded(outcome.exceeded);
  }

  if (!row.firstChattedAt) {
    await db
      .update(demoBot)
      .set({ firstChattedAt: now })
      .where(
        and(eq(demoBot.id, row.id), sql`${demoBot.firstChattedAt} is null`),
      );
  }
};

const CLAIM_ROLES = new Set(["owner", "admin"]);

/** True when the user is an owner or admin of the workspace. */
const canClaimInto = async (userId: string, workspaceId: string) => {
  const [row] = await db
    .select({ role: member.role })
    .from(member)
    .where(
      and(eq(member.userId, userId), eq(member.organizationId, workspaceId)),
    )
    .limit(1);
  return (
    !!row && row.role.split(",").some((role) => CLAIM_ROLES.has(role.trim()))
  );
};

/**
 * "Claim this bot": moves the demo agent and its knowledge (sources,
 * chunks, reading jobs) into the user's workspace, where they must be an
 * owner or admin. Visitors' chats with the demo stay behind and are deleted.
 * A demo is claimed once; an expired one cannot be claimed.
 */
export const claimDemoBot = async ({
  token,
  userId,
  workspaceId,
  now = new Date(),
}: {
  token: string;
  userId: string;
  workspaceId: string;
  now?: Date;
}) => {
  const demo = await findDemo(token);
  if (!demo) throw notFound();
  if (
    isDemoWorkspace(workspaceId) ||
    !(await canClaimInto(userId, workspaceId))
  ) {
    throw new HttpException(HttpStatusCode.FORBIDDEN, {
      code: "demo.claim_forbidden",
      message: "Only an owner or admin of the workspace can claim into it",
    });
  }
  await assertWorkspaceAgentQuota(workspaceId);

  const [found] = demo.agentId
    ? await db
        .select({ name: agent.name })
        .from(agent)
        .where(eq(agent.id, demo.agentId))
    : [];

  return insertWithGeneratedSlug(found?.name ?? demo.domain, (slug) =>
    db.transaction(async (tx) => {
      const [locked] = await tx
        .select()
        .from(demoBot)
        .where(eq(demoBot.id, demo.id))
        .for("update");
      if (locked?.claimedAt) {
        throw new HttpException(HttpStatusCode.CONFLICT, {
          code: "demo.already_claimed",
          message: "This demo bot was already claimed",
        });
      }
      const agentId = locked?.agentId;
      if (!agentId || locked.expiresAt <= now) {
        throw new HttpException(HttpStatusCode.GONE, {
          code: "demo.expired",
          message: "This demo has expired",
        });
      }

      await purgeDemoVisitorData(tx, agentId);
      const moved = await tx
        .update(agent)
        .set({ workspaceId, slug })
        .where(
          and(eq(agent.id, agentId), eq(agent.workspaceId, DEMO_WORKSPACE_ID)),
        )
        .returning({ id: agent.id });
      if (moved.length === 0) {
        throw new HttpException(HttpStatusCode.GONE, {
          code: "demo.expired",
          message: "This demo has expired",
        });
      }
      const sourceIds = tx
        .select({ id: dataSource.id })
        .from(dataSource)
        .where(eq(dataSource.agentId, agentId));
      await tx
        .update(ingestionJob)
        .set({ workspaceId })
        .where(
          and(
            eq(ingestionJob.workspaceId, DEMO_WORKSPACE_ID),
            or(
              inArray(ingestionJob.sourceId, sourceIds),
              eq(ingestionJob.agentId, agentId),
            ),
          ),
        );
      await tx
        .update(documentChunk)
        .set({ workspaceId })
        .where(eq(documentChunk.agentId, agentId));
      await tx
        .update(dataSource)
        .set({ workspaceId })
        .where(eq(dataSource.agentId, agentId));
      await tx
        .update(demoBot)
        .set({ claimedAt: now, claimedBy: userId })
        .where(eq(demoBot.id, demo.id));
      await recordAuditEvent(
        {
          workspaceId,
          actorType: "user",
          actorId: userId,
          action: "agent.demo_claimed",
          resourceType: "agent",
          resourceId: agentId,
          diff: { storeUrl: locked.storeUrl },
        },
        tx,
      );
      return { workspaceId, agentId };
    }),
  );
};

/** Workspaces the user may claim a demo into (owner or admin). */
export const listClaimTargets = async (userId: string) => {
  const rows = await db
    .select({
      id: organization.id,
      name: organization.name,
      slug: organization.slug,
      role: member.role,
    })
    .from(member)
    .innerJoin(organization, eq(organization.id, member.organizationId))
    .where(eq(member.userId, userId))
    .orderBy(organization.name);
  return rows
    .filter(
      (row) =>
        !isDemoWorkspace(row.id) &&
        row.role.split(",").some((role) => CLAIM_ROLES.has(role.trim())),
    )
    .map(({ id, name, slug }) => ({ id, name, slug }));
};

/**
 * The claim button: into one of the user's workspaces, or (no id) into a
 * new workspace named after the store, created through Better Auth with the
 * user's own session (its hooks run: saved replies, signup source).
 */
export const claimDemoBotForUser = async ({
  token,
  userId,
  workspaceId,
  headers,
}: {
  token: string;
  userId: string;
  workspaceId: string | null;
  headers: Headers;
}) => {
  let targetId = workspaceId;
  if (!targetId) {
    const demo = await findDemo(token);
    if (!demo) throw notFound();
    const created = await auth.api.createOrganization({
      body: {
        name: demo.domain,
        slug: buildAgentSlug(demo.domain, randomSlugSuffix()),
      },
      headers,
    });
    if (!created) throw notFound();
    targetId = created.id;
  }
  const claimed = await claimDemoBot({ token, userId, workspaceId: targetId });
  const [target] = await db
    .select({ slug: organization.slug })
    .from(organization)
    .where(eq(organization.id, targetId));
  return { ...claimed, workspaceSlug: target?.slug ?? "" };
};

/** Demo links the admin page lists, newest first. */
export const DEMO_LIST_LIMIT = 200;

/** Sales mode list: every demo with its funnel state. */
export const listDemoBots = async () => {
  const rows = await db
    .select({
      id: demoBot.id,
      token: demoBot.token,
      storeUrl: demoBot.storeUrl,
      domain: demoBot.domain,
      origin: demoBot.origin,
      expiresAt: demoBot.expiresAt,
      firstChattedAt: demoBot.firstChattedAt,
      claimedAt: demoBot.claimedAt,
      createdAt: demoBot.createdAt,
      hasAgent: sql<boolean>`${demoBot.agentId} is not null`,
    })
    .from(demoBot)
    .orderBy(desc(demoBot.createdAt))
    .limit(DEMO_LIST_LIMIT);
  return { demos: rows };
};

/** Funnel events (#352) of demos created in the window. */
export const countDemoFunnel = async (since: Date) => {
  const [row] = await db
    .select({
      created: count(),
      chatted: count(demoBot.firstChattedAt),
      claimed: count(demoBot.claimedAt),
    })
    .from(demoBot)
    .where(gte(demoBot.createdAt, since));
  return {
    created: row?.created ?? 0,
    chatted: row?.chatted ?? 0,
    claimed: row?.claimed ?? 0,
  };
};
