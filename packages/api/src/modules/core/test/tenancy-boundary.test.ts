import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as z from "zod";

import { auth } from "@workspace/auth/server";
import { eq, inArray } from "@workspace/db";
import { organization, user } from "@workspace/db/schema";
import { db } from "@workspace/db/server";
import {
  getDeleteUrl,
  getSignedUrl,
  storagePathSchema,
} from "@workspace/storage/server";

import { appRouter } from "../../../index";

const ORIGIN = "http://localhost:3000";
const PASSWORD = "TestPassword123!";
const RUN_ID = crypto.randomUUID().slice(0, 8);

const orgResponseSchema = z.object({
  organization: z.object({ id: z.string() }),
});

const uploadResponseSchema = z.object({
  uploadUrl: z.string().url(),
  path: z.string(),
});

const deleteResponseSchema = z.object({
  url: z.string().url(),
});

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
      const { url } = await getDeleteUrl({ path });
      const res = await fetch(url, { method: "DELETE" });
      if (!res.ok && res.status !== 404) {
        throw new Error(`Failed S3 cleanup for ${path}: ${res.status}`);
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

  it("rejects unauthenticated requests with 401 and untrusted CSRF origins with 403", async () => {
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

    const csrfRes = await appRouter.request(
      `${ORIGIN}/api/organizations/${orgAId}/logo`,
      {
        method: "POST",
        headers: {
          "content-type": "application/x-www-form-urlencoded",
          origin: "https://evil.example",
          cookie: ownerA.cookie,
        },
        body: "contentType=image/png&contentLength=16",
      },
    );
    expect(csrfRes.status).toBe(403);
  }, 15_000);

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
    expect(crossMutate.status).toBe(403);

    const ownRead = await appRouter.request(
      `${ORIGIN}/api/organizations/${orgAId}`,
      {
        headers: { cookie: ownerA.cookie },
      },
    );
    expect(ownRead.status).toBe(200);
    const body = orgResponseSchema.parse(await ownRead.json());
    expect(body.organization.id).toBe(orgAId);
  }, 15_000);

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
  }, 15_000);

  it("enforces path traversal, cross-tenant delete, and signed S3 upload/read contracts", async () => {
    expect(storagePathSchema.safeParse("../secret.pdf").success).toBe(false);
    expect(storagePathSchema.safeParse("/etc/passwd").success).toBe(false);
    expect(storagePathSchema.safeParse("a\\b.pdf").success).toBe(false);

    const traversalDelete = await appRouter.request(
      `${ORIGIN}/api/organizations/${orgAId}/logo?path=${encodeURIComponent("../secret.png")}`,
      {
        method: "DELETE",
        headers: { origin: ORIGIN, cookie: ownerA.cookie },
      },
    );
    expect(traversalDelete.status).toBe(422);

    const crossTenantDelete = await appRouter.request(
      `${ORIGIN}/api/organizations/${orgAId}/logo?path=${encodeURIComponent(`avatars/${orgBId}/fake.png`)}`,
      {
        method: "DELETE",
        headers: { origin: ORIGIN, cookie: ownerA.cookie },
      },
    );
    expect(crossTenantDelete.status).toBe(403);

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
    const { uploadUrl, path } = uploadResponseSchema.parse(await res.json());
    expect(path.startsWith(`avatars/${orgAId}/`)).toBe(true);
    uploadedPaths.push(path);

    const mismatchedPut = await fetch(uploadUrl, {
      method: "PUT",
      headers: {
        "content-type": "text/plain",
        "content-length": String(payload.byteLength),
      },
      body: payload,
    });
    expect(mismatchedPut.ok).toBe(false);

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
    expect(downloaded).toEqual(payload);

    const ownDelete = await appRouter.request(
      `${ORIGIN}/api/organizations/${orgAId}/logo?path=${encodeURIComponent(path)}`,
      {
        method: "DELETE",
        headers: { origin: ORIGIN, cookie: ownerA.cookie },
      },
    );
    expect(ownDelete.status).toBe(200);
    deleteResponseSchema.parse(await ownDelete.json());
  }, 15_000);
});
