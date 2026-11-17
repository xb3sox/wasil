import { Hono } from "hono";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { auth } from "@workspace/auth/server";
import { eq, inArray } from "@workspace/db";
import { organization, user } from "@workspace/db/schema";
import { db } from "@workspace/db/server";
import {
  getDeleteUrl,
  getSignedUrl,
  storagePathSchema,
} from "@workspace/storage/server";

import { localize } from "../../../middleware";
import { onError } from "../../../utils/on-error";
import { authRouter } from "../../auth/router";
import { organizationRouter } from "../../organization/router";

const appRouter = new Hono()
  .basePath("/api")
  .use(localize)
  .route("/auth", authRouter)
  .route("/organizations", organizationRouter)
  .onError(onError);

const ORIGIN = "http://localhost:3000";
const PASSWORD = "TestPassword123!";
const RUN_ID = crypto.randomUUID().slice(0, 8);

interface TestUser {
  id: string;
  email: string;
  cookie: string;
}

const uploadedPaths: string[] = [];
const createdOrgIds: string[] = [];
const createdUserIds: string[] = [];

async function createSignedInUser(label: string): Promise<TestUser> {
  const email = `p1-01-${label}-${RUN_ID}@example.com`;
  const signUp = await auth.api.signUpEmail({
    body: {
      email,
      password: PASSWORD,
      name: `Test ${label}`,
    },
  });

  createdUserIds.push(signUp.user.id);

  await db
    .update(user)
    .set({ emailVerified: true })
    .where(eq(user.id, signUp.user.id));

  const res = await appRouter.request(`${ORIGIN}/api/auth/sign-in/email`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: ORIGIN,
    },
    body: JSON.stringify({ email, password: PASSWORD }),
  });

  if (!res.ok) {
    throw new Error(`Sign-in failed for ${email}: ${res.status}`);
  }

  const cookie = res.headers
    .getSetCookie()
    .map((entry) => entry.split(";")[0])
    .join("; ");

  return { id: signUp.user.id, email, cookie };
}

describe("P1-01: Tenancy, Authorization, and Storage Boundaries", () => {
  let ownerA: TestUser;
  let ownerB: TestUser;
  let memberA: TestUser;
  let orgAId = "";
  let orgBId = "";

  beforeAll(async () => {
    ownerA = await createSignedInUser("owner-a");
    ownerB = await createSignedInUser("owner-b");
    memberA = await createSignedInUser("member-a");

    const orgA = await auth.api.createOrganization({
      body: {
        name: `Workspace A ${RUN_ID}`,
        slug: `ws-a-${RUN_ID}`,
        userId: ownerA.id,
      },
    });
    if (!orgA) throw new Error("Failed to create Org A");
    orgAId = orgA.id;
    createdOrgIds.push(orgAId);

    const orgB = await auth.api.createOrganization({
      body: {
        name: `Workspace B ${RUN_ID}`,
        slug: `ws-b-${RUN_ID}`,
        userId: ownerB.id,
      },
    });
    if (!orgB) throw new Error("Failed to create Org B");
    orgBId = orgB.id;
    createdOrgIds.push(orgBId);

    await auth.api.addMember({
      body: {
        userId: memberA.id,
        organizationId: orgAId,
        role: "member",
      },
    });
  }, 30_000);

  afterAll(async () => {
    for (const path of uploadedPaths) {
      try {
        const { url } = await getDeleteUrl({ path });
        await fetch(url, { method: "DELETE" });
      } catch {
        // Ignore cleanup failures for already-removed objects.
      }
    }

    if (createdOrgIds.length > 0) {
      await db
        .delete(organization)
        .where(inArray(organization.id, createdOrgIds));
    }
    if (createdUserIds.length > 0) {
      await db.delete(user).where(inArray(user.id, createdUserIds));
    }
  }, 30_000);

  it("rejects unauthenticated requests with 401", async () => {
    const getRes = await appRouter.request(
      `${ORIGIN}/api/organizations/${orgAId}`,
    );
    expect(getRes.status).toBe(401);

    const postRes = await appRouter.request(
      `${ORIGIN}/api/organizations/${orgAId}/logo`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: ORIGIN,
        },
        body: JSON.stringify({
          contentType: "image/png",
          contentLength: 16,
        }),
      },
    );
    expect(postRes.status).toBe(401);
  });

  it("rejects cross-organization read and mutation with 403", async () => {
    const crossRead = await appRouter.request(
      `${ORIGIN}/api/organizations/${orgBId}`,
      {
        headers: { cookie: ownerA.cookie },
      },
    );
    expect(crossRead.status).toBe(403);

    const crossMutate = await appRouter.request(
      `${ORIGIN}/api/organizations/${orgBId}/logo`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: ORIGIN,
          cookie: ownerA.cookie,
        },
        body: JSON.stringify({
          contentType: "image/png",
          contentLength: 16,
        }),
      },
    );
    expect([401, 403]).toContain(crossMutate.status);

    const ownRead = await appRouter.request(
      `${ORIGIN}/api/organizations/${orgAId}`,
      {
        headers: { cookie: ownerA.cookie },
      },
    );
    expect(ownRead.status).toBe(200);
    const body = (await ownRead.json()) as { organization: { id: string } };
    expect(body.organization.id).toBe(orgAId);
  });

  it("enforces organization RBAC role boundaries (member cannot update org)", async () => {
    const memberRead = await appRouter.request(
      `${ORIGIN}/api/organizations/${orgAId}`,
      {
        headers: { cookie: memberA.cookie },
      },
    );
    expect(memberRead.status).toBe(200);

    const memberUpdate = await appRouter.request(
      `${ORIGIN}/api/organizations/${orgAId}/logo`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: ORIGIN,
          cookie: memberA.cookie,
        },
        body: JSON.stringify({
          contentType: "image/png",
          contentLength: 16,
        }),
      },
    );
    expect(memberUpdate.status).toBe(403);
  });

  it("rejects path traversal and verifies tenant-prefixed S3 presigned upload/read", async () => {
    expect(storagePathSchema.safeParse("../secret.pdf").success).toBe(false);
    expect(storagePathSchema.safeParse("/etc/passwd").success).toBe(false);
    expect(storagePathSchema.safeParse("a\\b.pdf").success).toBe(false);

    const payload = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
    const res = await appRouter.request(
      `${ORIGIN}/api/organizations/${orgAId}/logo`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: ORIGIN,
          cookie: ownerA.cookie,
        },
        body: JSON.stringify({
          contentType: "image/png",
          contentLength: payload.byteLength,
        }),
      },
    );

    expect(res.status).toBe(200);
    const { uploadUrl, path } = (await res.json()) as {
      uploadUrl: string;
      path: string;
    };
    expect(path.startsWith(`avatars/${orgAId}/`)).toBe(true);
    uploadedPaths.push(path);

    const putRes = await fetch(uploadUrl, {
      method: "PUT",
      headers: {
        "content-type": "image/png",
        "content-length": String(payload.byteLength),
      },
      body: payload,
    });
    expect(putRes.status).toBe(200);

    const { url: signedGetUrl } = await getSignedUrl({ path });
    const getRes = await fetch(signedGetUrl);
    expect(getRes.status).toBe(200);
    const downloaded = new Uint8Array(await getRes.arrayBuffer());
    expect(Array.from(downloaded)).toEqual(Array.from(payload));
  });
});
