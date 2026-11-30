import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as z from "zod";

import { auth } from "@workspace/auth/server";
import { and, eq, inArray } from "@workspace/db";
import {
  aiCostEvent,
  auditEvent,
  dataSource,
  documentChunk,
  message,
  messageSource,
  organization,
  user,
} from "@workspace/db/schema";
import { db } from "@workspace/db/server";
import { getDeleteUrl } from "@workspace/storage/server";

import { appRouter } from "../../../index";
import { calculateModelCostUsd } from "../../chat/model-gateway";
import {
  claimAndProcessNextJob,
  processSourceIngestion,
} from "../../knowledge/indexer";
import { retrieveWorkspaceChunks } from "../../retrieval/retrieval-service";
import { scrubPii, scrubRecord } from "../adapters/trace-adapter";

const ORIGIN = "http://localhost:3000";
const PASSWORD = "TestPassword123!";
const RUN_ID = crypto.randomUUID().slice(0, 8);

const createdOrgIds: string[] = [];
const createdUserIds: string[] = [];
const uploadedS3Paths: string[] = [];

function buildMinimalPdfBuffer(text: string): Buffer {
  const safeText = text.replace(/[()\\]/g, " ");
  const stream = `BT /F1 12 Tf 72 720 Td (${safeText}) Tj ET`;
  const objs = [
    "1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n",
    "2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n",
    "3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj\n",
    `4 0 obj << /Length ${Buffer.byteLength(stream, "ascii")} >> stream\n${stream}\nendstream\nendobj\n`,
    "5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n",
  ];

  let body = "%PDF-1.4\n";
  const offsets: number[] = [0];
  for (const obj of objs) {
    offsets.push(Buffer.byteLength(body, "ascii"));
    body += obj;
  }
  const xrefOffset = Buffer.byteLength(body, "ascii");
  body += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objs.length; i++) {
    body += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  body += `trailer << /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.from(body, "ascii");
}

async function createUserWithCookie(label: string) {
  const email = `rag-${label}-${RUN_ID}@example.com`;
  const signUp = await auth.api.signUpEmail({
    body: { email, password: PASSWORD, name: `RAG ${label}` },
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
  if (!res.ok) throw new Error(`Sign-in failed: ${res.status}`);
  const cookie = res.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");
  return { id: signUp.user.id, cookie };
}

describe("P1-04..10: Knowledge Ingestion, pgvector Retrieval, Streaming Chat, Refusal & OTEL", () => {
  let ownerA: { id: string; cookie: string };
  let adminA: { id: string; cookie: string };
  let memberA: { id: string; cookie: string };
  let ownerB: { id: string; cookie: string };
  let orgAId = "";
  let orgBId = "";
  let agentAId = "";
  let agentBId = "";

  beforeAll(async () => {
    ownerA = await createUserWithCookie("owner-a");
    adminA = await createUserWithCookie("admin-a");
    memberA = await createUserWithCookie("member-a");
    ownerB = await createUserWithCookie("owner-b");

    const orgA = await auth.api.createOrganization({
      body: {
        name: `RAG Org A ${RUN_ID}`,
        slug: `rag-a-${RUN_ID}`,
        userId: ownerA.id,
      },
    });
    const orgB = await auth.api.createOrganization({
      body: {
        name: `RAG Org B ${RUN_ID}`,
        slug: `rag-b-${RUN_ID}`,
        userId: ownerB.id,
      },
    });
    if (!orgA || !orgB) throw new Error("Failed to create test orgs");
    orgAId = orgA.id;
    orgBId = orgB.id;
    createdOrgIds.push(orgAId, orgBId);

    await auth.api.addMember({
      body: { userId: adminA.id, organizationId: orgAId, role: "admin" },
    });
    await auth.api.addMember({
      body: { userId: memberA.id, organizationId: orgAId, role: "member" },
    });

    const agentResA = await appRouter.request(
      `${ORIGIN}/api/organizations/${orgAId}/agents`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: ORIGIN,
          cookie: ownerA.cookie,
        },
        body: JSON.stringify({
          name: "Support Bot A",
          slug: "support-bot-a",
        }),
      },
    );
    if (!agentResA.ok)
      throw new Error(`Create agent A failed: ${agentResA.status}`);
    const parsedA = z
      .object({ agent: z.object({ id: z.string() }) })
      .parse(await agentResA.json());
    agentAId = parsedA.agent.id;

    const agentResB = await appRouter.request(
      `${ORIGIN}/api/organizations/${orgBId}/agents`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: ORIGIN,
          cookie: ownerB.cookie,
        },
        body: JSON.stringify({
          name: "Support Bot B",
          slug: "support-bot-b",
        }),
      },
    );
    if (!agentResB.ok)
      throw new Error(`Create agent B failed: ${agentResB.status}`);
    const parsedB = z
      .object({ agent: z.object({ id: z.string() }) })
      .parse(await agentResB.json());
    agentBId = parsedB.agent.id;
  }, 30_000);

  afterAll(async () => {
    for (const path of uploadedS3Paths) {
      const { url } = await getDeleteUrl({ path });
      await fetch(url, { method: "DELETE" });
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

  it("enforces RBAC on agent publish/delete and uploads, parses, deduplicates, and retrieves PDF chunks", async () => {
    // Member cannot create source upload URL; admin can create source upload URL; admin cannot publish
    const memberUpload = await appRouter.request(
      `${ORIGIN}/api/organizations/${orgAId}/agents/${agentAId}/sources/upload-url`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: ORIGIN,
          cookie: memberA.cookie,
        },
        body: JSON.stringify({
          filename: "policy.pdf",
          contentType: "application/pdf",
          sizeBytes: 100,
        }),
      },
    );
    expect(memberUpload.status).toBe(403);

    const adminPublish = await appRouter.request(
      `${ORIGIN}/api/organizations/${orgAId}/agents/${agentAId}/releases`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: ORIGIN,
          cookie: adminA.cookie,
        },
        body: JSON.stringify({ changelog: "v1" }),
      },
    );
    expect(adminPublish.status).toBe(403);

    const ownerPublish = await appRouter.request(
      `${ORIGIN}/api/organizations/${orgAId}/agents/${agentAId}/releases`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: ORIGIN,
          cookie: ownerA.cookie,
        },
        body: JSON.stringify({ changelog: "v1" }),
      },
    );
    expect(ownerPublish.status).toBe(201);

    const audits = await db
      .select()
      .from(auditEvent)
      .where(
        and(
          eq(auditEvent.workspaceId, orgAId),
          eq(auditEvent.action, "agent.publish"),
        ),
      );
    expect(audits.length).toBe(1);

    const pdfBuf = buildMinimalPdfBuffer(
      "Annual plan refund policy: customers receive a full refund within 30 days of purchase.",
    );

    const uploadInit = await appRouter.request(
      `${ORIGIN}/api/organizations/${orgAId}/agents/${agentAId}/sources/upload-url`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: ORIGIN,
          cookie: adminA.cookie,
        },
        body: JSON.stringify({
          filename: "refund-policy.pdf",
          contentType: "application/pdf",
          sizeBytes: pdfBuf.byteLength,
        }),
      },
    );
    expect(uploadInit.status).toBe(201);
    const { sourceId, uploadUrl, storagePath } = z
      .object({
        sourceId: z.string(),
        uploadUrl: z.string().url(),
        storagePath: z.string(),
      })
      .parse(await uploadInit.json());

    expect(storagePath.startsWith(`${orgAId}/sources/${agentAId}/`)).toBe(true);
    uploadedS3Paths.push(storagePath);

    const putRes = await fetch(uploadUrl, {
      method: "PUT",
      headers: {
        "content-type": "application/pdf",
        "content-length": String(pdfBuf.byteLength),
      },
      body: new Uint8Array(pdfBuf),
    });
    expect(putRes.status).toBe(200);

    const procRes = await appRouter.request(
      `${ORIGIN}/api/organizations/${orgAId}/agents/${agentAId}/sources/${sourceId}/process`,
      {
        method: "POST",
        headers: { origin: ORIGIN, cookie: adminA.cookie },
      },
    );
    // The request only queues the file; the worker reads it from storage.
    expect(procRes.status).toBe(202);
    const procJson = z
      .object({ status: z.literal("queued"), sourceId: z.string() })
      .parse(await procRes.json());
    expect(procJson.sourceId).toBe(sourceId);
    const processed = await claimAndProcessNextJob({}, { workspaceId: orgAId });
    expect(processed?.status).toBe("ready");
    expect(processed?.totalChunks).toBeGreaterThan(0);

    // Duplicate upload should deduplicate cleanly
    const dupInit = await appRouter.request(
      `${ORIGIN}/api/organizations/${orgAId}/agents/${agentAId}/sources/upload-url`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: ORIGIN,
          cookie: adminA.cookie,
        },
        body: JSON.stringify({
          filename: "refund-policy-copy.pdf",
          contentType: "application/pdf",
          sizeBytes: pdfBuf.byteLength,
        }),
      },
    );
    const dupData = z
      .object({ sourceId: z.string() })
      .parse(await dupInit.json());
    const dupOutcome = await processSourceIngestion({
      workspaceId: orgAId,
      sourceId: dupData.sourceId,
      fileBuffer: pdfBuf,
    });
    expect(dupOutcome.deduplicated).toBe(true);

    // Cross-workspace retrieval isolation check
    const inDomain = await retrieveWorkspaceChunks({
      workspaceId: orgAId,
      agentId: agentAId,
      query: "What is the refund window for annual plans?",
      scoreThreshold: 0.1,
    });
    expect(inDomain.chunks.length).toBeGreaterThan(0);

    const crossTenant = await retrieveWorkspaceChunks({
      workspaceId: orgBId,
      agentId: agentBId,
      query: "What is the refund window for annual plans?",
      scoreThreshold: 0.1,
    });
    expect(crossTenant.chunks.length).toBe(0);

    // Grounded streaming chat + citations + cost ledger
    const chatRes = await appRouter.request(
      `${ORIGIN}/api/organizations/${orgAId}/agents/${agentAId}/chat/stream`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: ORIGIN,
          cookie: memberA.cookie,
        },
        body: JSON.stringify({
          minScoreThreshold: 0.1,
          messages: [
            { role: "user", content: "What is the annual plan refund window?" },
          ],
        }),
      },
    );
    expect(chatRes.status).toBe(200);
    const convId = chatRes.headers.get("X-Conversation-Id") ?? "";
    expect(convId.length).toBeGreaterThan(0);
    const sseText = await chatRes.text();
    expect(sseText).toContain("[1]");

    const savedMsgs = await db
      .select()
      .from(message)
      .where(eq(message.conversationId, convId));
    const agentMsg = savedMsgs.find((m) => m.senderType === "agent");
    expect(agentMsg?.isRefusal).toBe(false);

    const savedSources = await db
      .select()
      .from(messageSource)
      .where(eq(messageSource.messageId, agentMsg!.id));
    expect(savedSources.length).toBeGreaterThan(0);
    expect(savedSources[0]?.quotedContent).toContain("30 days");

    const costs = await db
      .select()
      .from(aiCostEvent)
      .where(eq(aiCostEvent.workspaceId, orgAId));
    expect(costs.length).toBeGreaterThan(0);

    // Multi-turn follow-up test (pronoun reference)
    const followUpRes = await appRouter.request(
      `${ORIGIN}/api/organizations/${orgAId}/agents/${agentAId}/chat/stream`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: ORIGIN,
          cookie: memberA.cookie,
        },
        body: JSON.stringify({
          conversationId: convId,
          minScoreThreshold: 0.1,
          messages: [
            { role: "user", content: "What is the annual plan refund window?" },
            {
              role: "assistant",
              content: "You get a full refund within 30 days.",
            },
            { role: "user", content: "Does it apply to me?" },
          ],
        }),
      },
    );
    expect(followUpRes.status).toBe(200);
    expect(followUpRes.headers.get("X-Refusal")).toBeNull();

    // Out-of-domain refusal test
    const refuseRes = await appRouter.request(
      `${ORIGIN}/api/organizations/${orgAId}/agents/${agentAId}/chat/stream`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: ORIGIN,
          cookie: memberA.cookie,
        },
        body: JSON.stringify({
          minScoreThreshold: 0.85,
          messages: [{ role: "user", content: "Who won the 2022 World Cup?" }],
        }),
      },
    );
    expect(refuseRes.status).toBe(200);
    expect(refuseRes.headers.get("X-Refusal")).toBe("true");
    const refuseText = await refuseRes.text();
    expect(refuseText).toContain(
      "I could not verify that from the available sources.",
    );

    // Delete source purges chunks cleanly
    const delRes = await appRouter.request(
      `${ORIGIN}/api/organizations/${orgAId}/agents/${agentAId}/sources/${sourceId}`,
      {
        method: "DELETE",
        headers: { origin: ORIGIN, cookie: adminA.cookie },
      },
    );
    expect(delRes.status).toBe(200);
    const remainingChunks = await db
      .select()
      .from(documentChunk)
      .where(eq(documentChunk.sourceId, sourceId));
    expect(remainingChunks.length).toBe(0);
    const remainingSource = await db
      .select()
      .from(dataSource)
      .where(eq(dataSource.id, sourceId));
    expect(remainingSource.length).toBe(0);
  }, 30_000);

  it("scrubs PII from telemetry and computes accurate gpt-4o-mini costs", () => {
    const scrubbed = scrubPii(
      "Contact alice@example.com or 555-123-4567 with sk-secret1234567890abcdef",
    );
    expect(scrubbed).not.toContain("alice@example.com");
    expect(scrubbed).not.toContain("555-123-4567");
    expect(scrubbed).not.toContain("sk-secret1234567890abcdef");
    expect(scrubbed).toContain("[REDACTED_EMAIL]");
    expect(scrubbed).toContain("[REDACTED_PHONE]");
    expect(scrubbed).toContain("[REDACTED_TOKEN]");

    const scrubbedObj = scrubRecord({
      messages: [
        {
          role: "user",
          content: "Email me at alice@example.com or 1700000000000",
        },
      ],
    });
    expect(JSON.stringify(scrubbedObj)).not.toContain("alice@example.com");
    expect(JSON.stringify(scrubbedObj)).toContain("1700000000000");

    expect(calculateModelCostUsd("gpt-4o-mini", 1000, 500)).toBe(0.00045);
  });
});
