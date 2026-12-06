import { createHmac } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { auth } from "@workspace/auth/server";
import { and, eq, inArray, like } from "@workspace/db";
import {
  auditEvent,
  organization,
  user,
  workspaceSecret,
} from "@workspace/db/schema";
import { db } from "@workspace/db/server";

/**
 * Salla routes (#99) against the real database. Salla itself is replaced by
 * spies on the service's network calls; the router's token storage, refresh
 * lock, uninstall webhook and tenancy checks run for real.
 */
const { WEBHOOK_SECRET, remote } = vi.hoisted(() => {
  process.env.SALLA_CLIENT_ID = "salla-client-test";
  process.env.SALLA_CLIENT_SECRET = "salla-client-secret-for-tests";
  process.env.SALLA_WEBHOOK_SECRET = "salla-webhook-secret-for-tests";
  return {
    WEBHOOK_SECRET: "salla-webhook-secret-for-tests",
    remote: {
      refreshCalls: [] as string[],
      lookupTokens: [] as string[],
    },
  };
});

vi.mock("../modules/integrations/salla/service", async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import("../modules/integrations/salla/service")
    >();
  return {
    ...actual,
    refreshSallaTokens: async (input: { refreshToken: string }) => {
      remote.refreshCalls.push(input.refreshToken);
      // Simulate network latency so concurrent callers overlap.
      await new Promise((resolve) => setTimeout(resolve, 50));
      const n = remote.refreshCalls.length;
      return {
        accessToken: `access-${n}`,
        refreshToken: `refresh-${n}`,
        expiresAt: Date.now() + 14 * 24 * 3600 * 1000,
      };
    },
    lookupSallaOrder: async (input: {
      accessToken: string;
      orderNumber: string;
      phone: string;
    }) => {
      remote.lookupTokens.push(input.accessToken);
      return input.phone.endsWith("557777777")
        ? {
            referenceId: input.orderNumber.replace(/^#/, ""),
            status: "تم التنفيذ",
            statusSlug: "completed",
            createdAt: null,
            total: 230,
            currency: "SAR",
          }
        : null;
    },
  };
});

const { appRouter } = await import("../index");
const { encryptWorkspaceSecret } =
  await import("../modules/tools/secrets-vault");
const service = await import("../modules/integrations/salla/service");

const ORIGIN = "http://localhost:3000";
const PASSWORD = "TestPassword123!";
const RUN_ID = crypto.randomUUID().slice(0, 8);
const MERCHANT = `9${Date.now()}`;
const userIds: string[] = [];
const orgIds: string[] = [];

interface Actor {
  id: string;
  cookie: string;
}

async function signIn(label: string): Promise<Actor> {
  const email = `salla-${label}-${RUN_ID}@example.com`;
  const signUp = await auth.api.signUpEmail({
    body: { email, password: PASSWORD, name: label },
  });
  userIds.push(signUp.user.id);
  await db
    .update(user)
    .set({ emailVerified: true })
    .where(eq(user.id, signUp.user.id));
  const res = await appRouter.request(`${ORIGIN}/api/auth/sign-in/email`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: ORIGIN },
    body: JSON.stringify({ email, password: PASSWORD }),
  });
  const cookie = res.headers
    .getSetCookie()
    .map((entry) => entry.split(";")[0])
    .filter((entry) => !entry?.includes("session_data"))
    .join("; ");
  return { id: signUp.user.id, cookie };
}

const call = (
  actor: Actor | null,
  path: string,
  init: { method?: string; body?: unknown } = {},
) =>
  appRouter.request(`${ORIGIN}${path}`, {
    method: init.method ?? (init.body === undefined ? "GET" : "POST"),
    headers: {
      ...(actor ? { cookie: actor.cookie } : {}),
      origin: ORIGIN,
      "content-type": "application/json",
    },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });

async function createOrg(owner: Actor, label: string) {
  const res = await call(owner, "/api/auth/organization/create", {
    body: { name: `Salla ${label}`, slug: `salla-${label}-${RUN_ID}` },
  });
  const { id } = (await res.json()) as { id: string };
  orgIds.push(id);
  return id;
}

async function seedConnection(workspaceId: string, expiresAt: number) {
  const values: [string, string][] = [
    [service.SALLA_ACCESS_TOKEN_SECRET, "access-0"],
    [service.SALLA_REFRESH_TOKEN_SECRET, "refresh-0"],
    [service.SALLA_TOKEN_EXPIRES_AT_SECRET, String(expiresAt)],
    [service.SALLA_MERCHANT_ID_SECRET, MERCHANT],
    [service.sallaMerchantMarker(MERCHANT), MERCHANT],
  ];
  await db
    .delete(workspaceSecret)
    .where(eq(workspaceSecret.workspaceId, workspaceId));
  await db.insert(workspaceSecret).values(
    values.map(([name, value]) => ({
      workspaceId,
      name,
      encryptedValue: encryptWorkspaceSecret(workspaceId, name, value),
    })),
  );
}

const sallaSecretNames = async (workspaceId: string) =>
  (
    await db
      .select({ name: workspaceSecret.name })
      .from(workspaceSecret)
      .where(
        and(
          eq(workspaceSecret.workspaceId, workspaceId),
          like(workspaceSecret.name, `${service.SALLA_SECRET_PREFIX}%`),
        ),
      )
  ).map((row) => row.name);

const postWebhook = (body: unknown, signature?: string) => {
  const raw = JSON.stringify(body);
  return appRouter.request(`${ORIGIN}/api/integrations/salla/webhook`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-salla-security-strategy": "Signature",
      "x-salla-signature":
        signature ??
        createHmac("sha256", WEBHOOK_SECRET).update(raw).digest("hex"),
    },
    body: raw,
  });
};

let owner: Actor;
let outsider: Actor;
let orgA: string;

beforeAll(async () => {
  owner = await signIn("owner");
  outsider = await signIn("outsider");
  orgA = await createOrg(owner, "a");
  await createOrg(outsider, "b");
}, 60_000);

afterAll(async () => {
  if (orgIds.length) {
    await db.delete(organization).where(inArray(organization.id, orgIds));
  }
  if (userIds.length) {
    await db.delete(user).where(inArray(user.id, userIds));
  }
});

describe("Salla routes", () => {
  it("install returns a Salla authorize URL bound to the workspace", async () => {
    const res = await call(
      owner,
      `/api/organizations/${orgA}/integrations/salla/install`,
      {
        body: {},
      },
    );
    expect(res.status).toBe(200);
    const { url } = (await res.json()) as { url: string };
    const parsed = new URL(url);
    expect(parsed.host).toBe("accounts.salla.sa");
    const state = service.verifySallaState(
      parsed.searchParams.get("state") ?? "",
      "salla-client-secret-for-tests",
    );
    expect(state).toMatchObject({ workspaceId: orgA, userId: owner.id });
  });

  it("other workspaces' members cannot install or look up orders", async () => {
    expect(
      (
        await call(
          outsider,
          `/api/organizations/${orgA}/integrations/salla/install`,
          {
            body: {},
          },
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await call(
          outsider,
          `/api/organizations/${orgA}/integrations/salla/orders/lookup`,
          { body: { orderNumber: "1", phone: "0557777777" } },
        )
      ).status,
    ).toBe(403);
  });

  it("refreshes an expiring token once, even under concurrent lookups", async () => {
    await seedConnection(orgA, Date.now() + 60_000);
    remote.refreshCalls.length = 0;
    remote.lookupTokens.length = 0;

    const lookups = await Promise.all(
      [1, 2, 3].map(async () =>
        call(
          owner,
          `/api/organizations/${orgA}/integrations/salla/orders/lookup`,
          {
            body: { orderNumber: "#279766354", phone: "0557777777" },
          },
        ),
      ),
    );
    expect(lookups.map((res) => res.status)).toEqual([200, 200, 200]);
    // The single-use refresh token was spent exactly once.
    expect(remote.refreshCalls).toEqual(["refresh-0"]);
    expect(remote.lookupTokens).toEqual(["access-1", "access-1", "access-1"]);
  });

  it("does not refresh a token that is still valid", async () => {
    await seedConnection(orgA, Date.now() + 7 * 24 * 3600 * 1000);
    remote.refreshCalls.length = 0;
    const res = await call(
      owner,
      `/api/organizations/${orgA}/integrations/salla/orders/lookup`,
      { body: { orderNumber: "279766354", phone: "0557777777" } },
    );
    expect(res.status).toBe(200);
    expect(remote.refreshCalls).toEqual([]);
  });

  it("answers a phone mismatch as not found", async () => {
    const res = await call(
      owner,
      `/api/organizations/${orgA}/integrations/salla/orders/lookup`,
      { body: { orderNumber: "279766354", phone: "0551111111" } },
    );
    expect(res.status).toBe(404);
  });

  it("rejects webhooks with a bad signature", async () => {
    const res = await postWebhook(
      { event: "app.uninstalled", merchant: MERCHANT },
      "0".repeat(64),
    );
    expect(res.status).toBe(401);
    expect(await sallaSecretNames(orgA)).toHaveLength(5);
  });

  it("acknowledges other events without changing anything", async () => {
    const res = await postWebhook({
      event: "order.created",
      merchant: MERCHANT,
    });
    expect(res.status).toBe(200);
    expect(await sallaSecretNames(orgA)).toHaveLength(5);
  });

  it("ignores an uninstall older than the current connection (replay)", async () => {
    const res = await postWebhook({
      event: "app.uninstalled",
      merchant: MERCHANT,
      created_at: new Date(Date.now() - 3600_000).toISOString(),
    });
    expect(res.status).toBe(200);
    expect(await sallaSecretNames(orgA)).toHaveLength(5);
  });

  it("app.uninstalled deletes the workspace's Salla secrets and audits it", async () => {
    const res = await postWebhook({
      event: "app.uninstalled",
      merchant: MERCHANT,
    });
    expect(res.status).toBe(200);
    expect(await sallaSecretNames(orgA)).toEqual([]);
    const [entry] = await db
      .select()
      .from(auditEvent)
      .where(
        and(
          eq(auditEvent.workspaceId, orgA),
          eq(auditEvent.action, "integration.salla_uninstalled"),
        ),
      );
    expect(entry?.actorType).toBe("webhook");

    const lookup = await call(
      owner,
      `/api/organizations/${orgA}/integrations/salla/orders/lookup`,
      { body: { orderNumber: "279766354", phone: "0557777777" } },
    );
    expect(lookup.status).toBe(404);
  });

  it("disconnect removes the connection for the workspace", async () => {
    await seedConnection(orgA, Date.now() + 7 * 24 * 3600 * 1000);
    const res = await call(
      owner,
      `/api/organizations/${orgA}/integrations/salla`,
      {
        method: "DELETE",
      },
    );
    expect(res.status).toBe(200);
    expect(await sallaSecretNames(orgA)).toEqual([]);
  });
});
