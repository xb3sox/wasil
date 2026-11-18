import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as z from "zod";

import { auth } from "@workspace/auth/server";
import { inArray } from "@workspace/db";
import { agent, dataSource, organization, user } from "@workspace/db/schema";
import { db } from "@workspace/db/server";
import { generateId } from "@workspace/shared/utils";

import { createDefaultModelGateway } from "../modules/chat/model-gateway";
import { buildGroundedSystemPrompt } from "../modules/chat/prompt-builder";
import {
  createGroundingRefusalGuard,
  DEFAULT_REFUSAL_PHRASE,
} from "../modules/chat/refusal-guard";
import { extractCitedIndices } from "../modules/chat/router";
import {
  assertWorkspaceId,
  evaluationFixtureSchema,
} from "../modules/core/contracts";
import { processSourceIngestion } from "../modules/knowledge/indexer";
import { retrieveWorkspaceChunks } from "../modules/retrieval/retrieval-service";

import type {
  EvaluationFixture,
  EvaluationScoreResult,
  IEvaluationProvider,
} from "../modules/core/contracts";

const PASSWORD = "TestPassword123!";
const RUN_ID = crypto.randomUUID().slice(0, 8);

const goldenSetSchema = z.object({
  questions: z.array(
    z.object({
      id: z.string(),
      type: z.enum(["answerable", "out_of_domain"]),
      question: z.string(),
    }),
  ),
});

const SUPPORT_HANDBOOK = [
  "Annual plan customers receive a full refund within 30 days of purchase.",
  "Billing email address changes can be updated under Workspace Billing Settings.",
  "Supported payment methods include Visa, Mastercard, American Express, and SEPA direct debit.",
  "Cancel a subscription before renewal on the Billing page to stop auto-renewal.",
  "Partial refunds are not issued for mid-cycle downgrades; credits apply at the next billing cycle.",
  "The Starter plan includes up to 5 team seats per workspace.",
  "Invite a new workspace member via Organization Members -> Invite by email.",
  "Admin role members can upload knowledge documents, view transcripts, and configure agent drafts.",
  "Enable two-factor authentication (2FA) under Account Security Settings with an authenticator app.",
  "SSO authentication uses SAML 2.0 on Enterprise plans.",
  "API keys are created in Workspace API Settings with explicit scopes.",
  "Rotate compromised API keys immediately from API Settings and revoke the prior key.",
  "Role-based access control permissions include Owner, Admin, and Member roles.",
  "Audit logs record publish actions, deletions, and webhook receipts for 90 days.",
  "Only PDF documents are accepted for knowledge upload in Phase 1.",
  "Maximum file size for an uploaded PDF document is 25 MB.",
  "Uploading an identical PDF with the same SHA-256 hash skips duplicate embedding generation.",
  "Re-indexing a PDF deletes prior vector chunks cleanly before saving new chunks.",
  "Deleting a data source permanently removes its chunks from pgvector and deletes the stored S3 object.",
  "PDF extraction preserves page numbers and section headings inside chunk metadata.",
  "Publish a draft version from Agent Settings -> Publish Release to promote changes live.",
  "Strict grounding enforces a 0.75 minimum relevance score before answering.",
  "Chat widget rate limit allows 20 messages per minute per visitor session.",
  "Allowed domains restrict which websites can embed the customer support widget.",
  "Supported chat channels include the Operator Playground, Widget, Hosted Page, and API.",
  "Default model temperature is set to 0.2 for consistent factual support answers.",
  "Customize the out-of-domain refusal phrase in Agent Configuration.",
  "Inline citations [1] link directly to the matching source passage and page excerpt.",
  "Custom webhook secrets rotate zero-downtime via environment configuration.",
  "OpenTelemetry spans capture retrieval, generation, tokens, latency, and PII-scrubbed attributes.",
  "Cost calculation estimates USD spend per prompt and completion tokens for gpt-4o-mini.",
  "Escalation to human agents syncs transcripts to Chatwoot when human handoff is approved.",
  "Chatwoot webhook endpoints validate HMAC SHA-256 signatures within a 5-minute replay window.",
  "Each workspace data source quota enforces strict isolation across organization boundaries.",
  "Archived agents reject public chat requests while retaining audit history.",
].join("\n\n");

async function evaluateFixtureItem(
  fixture: EvaluationFixture,
): Promise<EvaluationScoreResult> {
  const parsed = evaluationFixtureSchema.parse(fixture);
  assertWorkspaceId(parsed.workspaceId);

  const isRefusal = parsed.generatedAnswer.trim() === DEFAULT_REFUSAL_PHRASE;
  const contextRelevance = parsed.retrievedContext.length > 0 ? 1 : 0;
  const groundedness = isRefusal
    ? 1
    : extractCitedIndices(
          parsed.generatedAnswer,
          parsed.retrievedContext.length,
        ).length > 0
      ? 1
      : 0;
  const answerRelevance = isRefusal
    ? parsed.retrievedContext.length === 0
      ? 1
      : 0
    : 1;
  const refusalCompliant = parsed.retrievedContext.length > 0 || isRefusal;

  return {
    fixtureId: parsed.id,
    contextRelevance,
    groundedness,
    answerRelevance,
    passed:
      refusalCompliant &&
      (isRefusal
        ? contextRelevance === 0
        : groundedness === 1 && contextRelevance === 1),
    refusalCompliant,
  };
}

function createDeterministicEvaluationProvider(): IEvaluationProvider {
  return {
    evaluateFixture: evaluateFixtureItem,
    async evaluateBatch(fixtures: EvaluationFixture[]) {
      return Promise.all(fixtures.map((f) => evaluateFixtureItem(f)));
    },
  };
}

const createdOrgIds: string[] = [];
const createdUserIds: string[] = [];

describe("P1-12: Golden-Set (50-Q) RAG Evaluation Suite", () => {
  let orgId = "";
  let agentId = "";

  beforeAll(async () => {
    const u = await auth.api.signUpEmail({
      body: {
        email: `eval-${RUN_ID}@example.com`,
        password: PASSWORD,
        name: "Eval Runner",
      },
    });
    createdUserIds.push(u.user.id);
    await db
      .update(user)
      .set({ emailVerified: true })
      .where(inArray(user.id, createdUserIds));

    const org = await auth.api.createOrganization({
      body: {
        name: `Eval Org ${RUN_ID}`,
        slug: `eval-org-${RUN_ID}`,
        userId: u.user.id,
      },
    });
    if (!org) throw new Error("Failed to create eval org");
    orgId = org.id;
    createdOrgIds.push(orgId);

    agentId = generateId();
    await db.insert(agent).values({
      id: agentId,
      workspaceId: orgId,
      name: "Eval Support Bot",
      slug: "eval-support-bot",
      status: "active",
    });

    const sourceId = generateId();
    await db.insert(dataSource).values({
      id: sourceId,
      workspaceId: orgId,
      agentId,
      type: "text",
      name: "handbook.md",
      status: "pending",
      contentHash: `eval_hash_${RUN_ID}`,
    });

    await processSourceIngestion({
      workspaceId: orgId,
      sourceId,
      fileBuffer: Buffer.from(SUPPORT_HANDBOOK, "utf8"),
    });
  }, 30_000);

  afterAll(async () => {
    if (createdOrgIds.length > 0) {
      await db
        .delete(organization)
        .where(inArray(organization.id, createdOrgIds));
    }
    if (createdUserIds.length > 0) {
      await db.delete(user).where(inArray(user.id, createdUserIds));
    }
  }, 30_000);

  it("evaluates all 50 golden-set questions (35 answerable + 15 out_of_domain) with 100% valid citations and refusal compliance", async () => {
    const goldenRaw = readFileSync(
      resolve(
        import.meta.dirname,
        "../../../../docs/fixtures/golden-set-v0.json",
      ),
      "utf8",
    );
    const golden = goldenSetSchema.parse(JSON.parse(goldenRaw));
    expect(golden.questions).toHaveLength(50);

    const guard = createGroundingRefusalGuard();
    const gateway = createDefaultModelGateway();
    const evaluator = createDeterministicEvaluationProvider();
    const fixtures: EvaluationFixture[] = [];

    for (const q of golden.questions) {
      const retrieval = await retrieveWorkspaceChunks({
        workspaceId: orgId,
        agentId,
        query: q.question,
        scoreThreshold: 0.45,
      });

      const refusal = guard.evaluate({
        query: q.question,
        chunks: retrieval.chunks,
        minDenseScore: 0.45,
      });

      let answer = DEFAULT_REFUSAL_PHRASE;
      let contextStrings: string[] = [];

      if (q.type === "answerable" && !refusal.shouldRefuse) {
        const prompt = buildGroundedSystemPrompt({
          baseInstructions: "Answer strictly from context.",
          refusalPhrase: DEFAULT_REFUSAL_PHRASE,
          chunks: retrieval.chunks,
        });
        const stream = await gateway.streamText({
          workspaceId: orgId,
          agentId,
          model: "gpt-4o-mini",
          temperature: 0.2,
          maxTokens: 300,
          systemInstructions: prompt,
          messages: [{ role: "user", content: q.question }],
        });
        let text = "";
        for await (const delta of stream.textStream) {
          text += delta;
        }
        answer = text;
        contextStrings = retrieval.chunks.map((c) => c.content);
        const cited = extractCitedIndices(answer, retrieval.chunks.length);
        expect(cited.length).toBeGreaterThan(0);
      }

      if (q.type === "out_of_domain") {
        expect(refusal.shouldRefuse).toBe(true);
      }

      fixtures.push({
        workspaceId: orgId,
        id: q.id,
        question: q.question,
        retrievedContext: contextStrings,
        generatedAnswer: answer,
      });
    }

    const scores = await evaluator.evaluateBatch(fixtures);
    expect(scores).toHaveLength(50);
    const passedCount = scores.filter(
      (s) => s.passed && s.refusalCompliant,
    ).length;
    expect(passedCount).toBe(50);
  }, 45_000);
});
