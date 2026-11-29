import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as z from "zod";

import { auth } from "@workspace/auth/server";
import { eq, inArray } from "@workspace/db";
import {
  agent as agentTable,
  customer,
  dataSource,
  ingestionJob,
  organization,
  user,
} from "@workspace/db/schema";
import { db } from "@workspace/db/server";
import {
  KNOWLEDGE_MAX_FILE_BYTES,
  KNOWLEDGE_UPLOAD_TYPES,
} from "@workspace/shared/constants";

import { appRouter } from "../index";
import {
  GENERIC_FAILURE_REASON,
  publicFailureReason,
  withPublicReason,
} from "../modules/knowledge/failure-reason";

const ORIGIN = "http://localhost:3000";
const PASSWORD = "TestPassword123!";
const RUN_ID = crypto.randomUUID().slice(0, 8);
const createdOrgIds: string[] = [];
const createdUserIds: string[] = [];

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

const listSchema = z.object({
  sources: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      status: z.string(),
      lastError: z.string().nullable(),
    }),
  ),
});

describe("knowledge sources API used by the Add sources sheet", () => {
  let cookie = "";
  let orgId = "";
  let agentId = "";

  beforeAll(async () => {
    const email = `knowledge-sources-${RUN_ID}@example.com`;
    const signUp = await auth.api.signUpEmail({
      body: { email, password: PASSWORD, name: "Sources" },
    });
    createdUserIds.push(signUp.user.id);
    await db
      .update(user)
      .set({ emailVerified: true })
      .where(eq(user.id, signUp.user.id));
    const signIn = await appRouter.request(`${ORIGIN}/api/auth/sign-in/email`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: ORIGIN },
      body: JSON.stringify({ email, password: PASSWORD }),
    });
    cookie = signIn.headers
      .getSetCookie()
      .map((entry) => entry.split(";")[0])
      .filter((entry) => !entry?.includes("session_data"))
      .join("; ");

    const org = await auth.api.createOrganization({
      body: {
        name: `Sources ${RUN_ID}`,
        slug: `sources-${RUN_ID}`,
        userId: signUp.user.id,
      },
    });
    if (!org) throw new Error("Failed to create organization");
    orgId = org.id;
    createdOrgIds.push(org.id);

    const created = await call(cookie, `/${orgId}/agents`, {
      body: { name: "Sources agent", language: "en" },
    });
    if (created.status !== 201) throw new Error("Failed to create agent");
    agentId = z
      .object({ agent: z.object({ id: z.string() }) })
      .parse(await created.json()).agent.id;
  }, 30_000);

  afterAll(async () => {
    await db.delete(agentTable).where(eq(agentTable.workspaceId, orgId));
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

  const sourcesUrl = () => `/${orgId}/agents/${agentId}/sources`;

  it("indexes pasted text and a Q&A set without S3 or the network", async () => {
    const text = await call(cookie, `${sourcesUrl()}/inline`, {
      body: {
        name: "Return policy",
        type: "text",
        contentType: "text/plain",
        content: "Returns are accepted within 14 days with the receipt.",
      },
    });
    expect(text.status).toBe(201);
    expect(((await text.json()) as { status: string }).status).toBe("ready");

    const qa = await call(cookie, `${sourcesUrl()}/inline`, {
      body: {
        name: "Opening hours",
        type: "qa",
        contentType: "application/x-qa+json",
        content: JSON.stringify([
          { question: "متى تفتحون؟", answer: "من الأحد إلى الخميس" },
        ]),
      },
    });
    expect(qa.status).toBe(201);
  });

  it("answers 422 with the reason when a Q&A set is malformed, and lists it as failed with that reason", async () => {
    const res = await call(cookie, `${sourcesUrl()}/inline`, {
      body: {
        name: "Broken Q&A",
        type: "qa",
        contentType: "application/x-qa+json",
        content: JSON.stringify([{ question: "Only a question" }]),
      },
    });
    expect(res.status).toBe(422);
    const failure = z
      .object({ sourceId: z.string(), errorMessage: z.string() })
      .parse(await res.json());
    expect(failure.errorMessage).toMatch(/question and answer/i);

    const listed = listSchema.parse(
      await (await call(cookie, sourcesUrl(), { method: "GET" })).json(),
    );
    const failed = listed.sources.find(
      (source) => source.id === failure.sourceId,
    );
    expect(failed).toMatchObject({
      status: "failed",
      lastError: failure.errorMessage,
    });
    const ready = listed.sources.filter((source) => source.status === "ready");
    expect(ready.length).toBeGreaterThanOrEqual(2);
    for (const source of ready) expect(source.lastError).toBeNull();

    // The sheet removes the failed copy after showing the reason.
    const removed = await call(cookie, `${sourcesUrl()}/${failure.sourceId}`, {
      method: "DELETE",
    });
    expect(removed.status).toBe(200);
  });

  it("reports the latest failed job as the reason", async () => {
    const [source] = await db
      .insert(dataSource)
      .values({
        workspaceId: orgId,
        agentId,
        type: "file",
        name: "scan.pdf",
        status: "failed",
        contentHash: `test-${RUN_ID}`,
      })
      .returning();
    if (!source) throw new Error("Failed to insert source");
    await db.insert(ingestionJob).values([
      {
        workspaceId: orgId,
        sourceId: source.id,
        idempotencyKey: `${source.id}:old`,
        status: "failed",
        errorMessage: "first reason",
        createdAt: new Date(Date.now() - 60_000),
      },
      {
        workspaceId: orgId,
        sourceId: source.id,
        idempotencyKey: `${source.id}:new`,
        status: "failed",
        errorMessage: "latest reason",
      },
    ]);

    const listed = listSchema.parse(
      await (await call(cookie, sourcesUrl(), { method: "GET" })).json(),
    );
    expect(
      listed.sources.find((item) => item.id === source.id)?.lastError,
    ).toBe("latest reason");
  });

  it("never lists an internal error as the failure reason", () => {
    expect(publicFailureReason(null)).toBeNull();
    expect(publicFailureReason("  ")).toBeNull();
    expect(publicFailureReason("Invalid PDF signature")).toBe(
      "Invalid PDF signature",
    );
    expect(
      publicFailureReason("Invalid Q&A JSON format; each item needs an answer"),
    ).toMatch(/^Invalid Q&A JSON format/);
    for (const internal of [
      "Failed query: insert into data_source (id) values ($1) params: abc",
      "fetch failed",
      "Incorrect API key provided: <your-op*********key>.",
      "connect ECONNREFUSED 127.0.0.1:5432",
      "Blocked private storageUrl hostname",
      "The request signature we calculated does not match: SignatureDoesNotMatch",
    ]) {
      expect(publicFailureReason(internal)).toBe(GENERIC_FAILURE_REASON);
    }
    expect(
      publicFailureReason(`See https://x.example/a?id=1 ${"y".repeat(500)}`),
    ).toMatch(/^See \[link\] y+$/);
    const ready: { status: string; errorMessage?: string } = {
      status: "ready",
    };
    const failed: { status: string; errorMessage?: string } = {
      status: "failed",
      errorMessage: "fetch failed",
    };
    expect(withPublicReason(ready)).toEqual({ status: "ready" });
    expect(withPublicReason(failed)).toEqual({
      status: "failed",
      errorMessage: GENERIC_FAILURE_REASON,
    });
    expect(publicFailureReason("a ".repeat(400))?.length).toBeLessThanOrEqual(
      300,
    );
  });

  it("validates upload requests against the shared types and size limit", async () => {
    const upload = (body: Record<string, unknown>) =>
      call(cookie, `${sourcesUrl()}/upload-url`, { body });

    const wrongType = await upload({
      filename: "sheet.xlsx",
      contentType:
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      sizeBytes: 100,
    });
    expect(wrongType.status).toBe(422);

    const tooBig = await upload({
      filename: "big.pdf",
      contentType: "application/pdf",
      sizeBytes: KNOWLEDGE_MAX_FILE_BYTES + 1,
    });
    expect(tooBig.status).toBe(422);

    // Every shared type passes validation (the response may still fail later
    // on storage, but never on the schema).
    for (const contentType of KNOWLEDGE_UPLOAD_TYPES) {
      const res = await upload({
        filename: "file.bin",
        contentType,
        sizeBytes: 1_000,
      });
      expect(res.status).not.toBe(422);
    }
  });
});
