import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as z from "zod";

import { inArray } from "@workspace/db";
import {
  agent,
  dataSource,
  documentChunk,
  organization,
} from "@workspace/db/schema";
import { db } from "@workspace/db/server";
import { generateId } from "@workspace/shared/utils";

import { createGroundingRefusalGuard } from "../modules/chat/refusal-guard";
import { GOLDEN_HANDBOOK_SECTIONS } from "../modules/evaluations/golden-handbook";
import { estimateTokens } from "../modules/knowledge/chunker";
import { createDeterministicEmbeddingProvider } from "../modules/knowledge/embeddings";
import {
  DEFAULT_CALIBRATED_THRESHOLD,
  DEFAULT_RETRIEVAL_LIMIT,
  retrieveWorkspaceChunks,
} from "../modules/retrieval/retrieval-service";

/**
 * Retrieval evaluation over docs/fixtures/golden-set-ar-v1.json (Arabic-first,
 * bilingual) and the English golden set v0. Runs the production retrieval
 * path with the offline deterministic embedder, so the dense leg is a lexical
 * proxy: the numbers measure the lexical leg, fusion and tenant scoping, not
 * semantic quality. See docs/fixtures/README.md.
 */

const FIXTURE_DIR = resolve(import.meta.dirname, "../../../../docs/fixtures");
const REPORT_DIR = resolve(import.meta.dirname, "../../reports");

const arabicSetSchema = z.object({
  chunks: z.array(
    z.object({ id: z.string(), heading: z.string(), content: z.string() }),
  ),
  cases: z.array(
    z.object({
      id: z.string(),
      category: z.string(),
      question: z.string(),
      expected: z.array(z.string()),
    }),
  ),
});

const englishSetSchema = z.object({
  questions: z.array(
    z.object({
      id: z.string(),
      type: z.enum(["answerable", "out_of_domain"]),
      question: z.string(),
    }),
  ),
});

interface EvalCase {
  id: string;
  category: string;
  question: string;
  expected: string[];
}

interface CategoryMetrics {
  category: string;
  n: number;
  /** answerable: expected chunk among the top-k the pipeline returns */
  recallAtK: number;
  /** answerable: mean reciprocal rank of the first expected chunk */
  mrr: number;
  /** answerable: not refused AND expected chunk in top-k */
  answered: number;
  /** unanswerable: share NOT refused (lower is better) */
  falsePositive: number;
}

const ARABIC_CATEGORIES = new Set([
  "msa",
  "dialect",
  "spelling",
  "digits",
  "prefix",
  "code_switch",
]);

/**
 * Regression floors, set just under the values achieved by #43 slice 1
 * (docs/fixtures/README.md). Ranking = threshold 0 (lexical + fusion
 * quality); pipeline = the production refusal threshold. Raise them when
 * retrieval improves; lowering one needs evidence in the PR.
 */
const RANKING_FLOORS: Record<string, { recall: number; mrr: number }> = {
  msa: { recall: 0.88, mrr: 0.9 },
  dialect: { recall: 0.8, mrr: 0.65 },
  spelling: { recall: 0.77, mrr: 0.65 },
  digits: { recall: 0.85, mrr: 0.75 },
  prefix: { recall: 0.88, mrr: 0.9 },
  code_switch: { recall: 0.85, mrr: 0.9 },
  english: { recall: 0.85, mrr: 0.9 },
  "arabic answerable": { recall: 0.94, mrr: 0.85 },
};
const PIPELINE_FLOOR_AR = {
  recall: 0.65,
  mrr: 0.65,
  // dense-only refusal with the offline embedder answers 25% (13 of 52)
  answered: 0.23,
  maxFalsePositive: 0.1,
};
// English golden set v0: 100% recall and 1 of 15 false positives before and
// after; the tolerance is one question.
const ENGLISH_FLOOR = { recall: 0.97, mrr: 0.97, maxFalsePositive: 0.14 };

const embedder = createDeterministicEmbeddingProvider();
const createdOrgIds: string[] = [];

async function seedKnowledgeBase(
  label: string,
  chunks: Array<{ id: string; heading: string; content: string }>,
) {
  const runId = generateId();
  const orgId = `org_${label}_${runId}`;
  const agentId = `agt_${label}_${runId}`;
  const sourceId = `src_${label}_${runId}`;
  await db.insert(organization).values({
    id: orgId,
    name: `Retrieval eval ${label} ${runId}`,
    slug: `retrieval-eval-${label}-${runId.toLowerCase()}`,
    createdAt: new Date(),
  });
  createdOrgIds.push(orgId);
  await db.insert(agent).values({
    id: agentId,
    workspaceId: orgId,
    name: `Retrieval eval ${label}`,
    slug: `retrieval-eval-${label}`,
    status: "active",
  });
  const embedded = await embedder.generateEmbeddings({
    workspaceId: orgId,
    texts: chunks.map((c) => c.content),
  });
  await db.insert(dataSource).values({
    id: sourceId,
    workspaceId: orgId,
    agentId,
    type: "text",
    name: `${label}.md`,
    status: "ready",
    contentHash: `eval_${runId}`,
    embeddingModel: embedded.model,
    totalChunks: chunks.length,
  });
  const dbIdToFixtureId = new Map<string, string>();
  const rows = chunks.map((c, idx) => {
    // Run-scoped but fixture-ordered ids: ties in score are broken by id in
    // the SQL, so this keeps the ranking identical from run to run.
    const id = `${runId}_${c.id}`;
    dbIdToFixtureId.set(id, c.id);
    return {
      id,
      sourceId,
      workspaceId: orgId,
      agentId,
      chunkIndex: idx,
      content: c.content,
      tokenCount: estimateTokens(c.content),
      heading: c.heading,
      embedding: embedded.embeddings[idx]?.embedding ?? [],
    };
  });
  await db.insert(documentChunk).values(rows);
  return { orgId, agentId, dbIdToFixtureId };
}

interface CaseResult {
  category: string;
  answerable: boolean;
  /** 1-based rank of the first expected chunk, 0 when absent */
  rank: number;
  refused: boolean;
}

const pct = (v = 0) => `${(v * 100).toFixed(0)}%`;
const share = (part: number, of: number) => (of === 0 ? 0 : part / of);
const find = (rows: CategoryMetrics[], category: string) => {
  const row = rows.find((r) => r.category === category);
  if (!row) throw new Error(`no metrics for ${category}`);
  return row;
};

function summarise(category: string, rows: CaseResult[]): CategoryMetrics {
  const answerable = rows.filter((r) => r.answerable);
  const unanswerable = rows.filter((r) => !r.answerable);
  return {
    category,
    n: rows.length,
    recallAtK: share(
      answerable.filter((r) => r.rank > 0).length,
      answerable.length,
    ),
    mrr: share(
      answerable.reduce((sum, r) => sum + (r.rank ? 1 / r.rank : 0), 0),
      answerable.length,
    ),
    answered: share(
      answerable.filter((r) => r.rank > 0 && !r.refused).length,
      answerable.length,
    ),
    falsePositive: share(
      unanswerable.filter((r) => !r.refused).length,
      unanswerable.length,
    ),
  };
}

async function evaluate(
  kb: Awaited<ReturnType<typeof seedKnowledgeBase>>,
  cases: EvalCase[],
  threshold: number,
): Promise<{ metrics: CategoryMetrics[]; misses: string[] }> {
  const guard = createGroundingRefusalGuard();
  const misses: string[] = [];
  const perCase: CaseResult[] = [];

  for (const tc of cases) {
    const result = await retrieveWorkspaceChunks(
      {
        workspaceId: kb.orgId,
        agentId: kb.agentId,
        query: tc.question,
        scoreThreshold: threshold,
      },
      { embedder },
    );
    const ids = result.chunks.map((c) => kb.dbIdToFixtureId.get(c.chunkId));
    const firstHit = ids.findIndex((id) => !!id && tc.expected.includes(id));
    const refusal = guard.evaluate({
      query: tc.question,
      chunks: result.chunks,
      minDenseScore: threshold,
    });
    const answerable = tc.expected.length > 0;
    const rank = firstHit === -1 ? 0 : firstHit + 1;
    if (answerable ? rank === 0 : !refusal.shouldRefuse) {
      misses.push(
        `- ${tc.id} (${tc.category}): top = ${ids.slice(0, 3).join(", ") || "none"}`,
      );
    }
    perCase.push({
      category: tc.category,
      answerable,
      rank,
      refused: refusal.shouldRefuse,
    });
  }

  const categories = [...new Set(perCase.map((c) => c.category))];
  const rows = [
    ...categories.map((cat) =>
      summarise(
        cat,
        perCase.filter((r) => r.category === cat),
      ),
    ),
    summarise(
      "answerable (all)",
      perCase.filter((r) => r.answerable),
    ),
  ];
  const arabicRows = perCase.filter(
    (r) => r.answerable && ARABIC_CATEGORIES.has(r.category),
  );
  return {
    metrics:
      arabicRows.length > 0
        ? [...rows, summarise("arabic answerable", arabicRows)]
        : rows,
    misses,
  };
}

function toMarkdown(title: string, rows: CategoryMetrics[]): string {
  return [
    `### ${title}`,
    `| category | n | recall@${DEFAULT_RETRIEVAL_LIMIT} | MRR | answered | unanswerable FP |`,
    "|---|---|---|---|---|---|",
    ...rows.map(
      (r) =>
        `| ${r.category} | ${r.n} | ${r.category === "unanswerable" ? "-" : pct(r.recallAtK)} | ${r.category === "unanswerable" ? "-" : r.mrr.toFixed(3)} | ${r.category === "unanswerable" ? "-" : pct(r.answered)} | ${r.category === "unanswerable" ? pct(r.falsePositive) : "-"} |`,
    ),
  ].join("\n");
}

describe("Arabic retrieval evaluation (golden-set-ar-v1)", () => {
  const arabic = arabicSetSchema.parse(
    JSON.parse(
      readFileSync(resolve(FIXTURE_DIR, "golden-set-ar-v1.json"), "utf8"),
    ),
  );
  const english = englishSetSchema.parse(
    JSON.parse(
      readFileSync(resolve(FIXTURE_DIR, "golden-set-v0.json"), "utf8"),
    ),
  );
  const englishCases: EvalCase[] = english.questions.map((q) => ({
    id: q.id,
    category: q.type === "answerable" ? "english v0" : "unanswerable",
    question: q.question,
    expected: q.type === "answerable" ? [q.id] : [],
  }));

  let arabicKb: Awaited<ReturnType<typeof seedKnowledgeBase>>;
  let englishKb: Awaited<ReturnType<typeof seedKnowledgeBase>>;

  beforeAll(async () => {
    arabicKb = await seedKnowledgeBase("ar", arabic.chunks);
    englishKb = await seedKnowledgeBase(
      "en",
      GOLDEN_HANDBOOK_SECTIONS.map((s) => ({ ...s })),
    );
  }, 60_000);

  afterAll(async () => {
    if (createdOrgIds.length > 0) {
      await db
        .delete(organization)
        .where(inArray(organization.id, createdOrgIds));
    }
  }, 30_000);

  it("fixture is well formed", () => {
    const chunkIds = new Set(arabic.chunks.map((c) => c.id));
    expect(arabic.cases.length).toBeGreaterThanOrEqual(40);
    for (const tc of arabic.cases) {
      for (const id of tc.expected) expect(chunkIds.has(id)).toBe(true);
      expect(tc.expected.length === 0).toBe(tc.category === "unanswerable");
    }
    expect(new Set(arabic.cases.map((c) => c.id)).size).toBe(
      arabic.cases.length,
    );
  });

  it("reports recall, MRR and refusal metrics per category", async () => {
    const T = DEFAULT_CALIBRATED_THRESHOLD;
    const arRanking = await evaluate(arabicKb, arabic.cases, 0);
    const arPipeline = await evaluate(arabicKb, arabic.cases, T);
    const enRanking = await evaluate(englishKb, englishCases, 0);
    const enPipeline = await evaluate(englishKb, englishCases, T);
    const report = [
      toMarkdown("golden-set-ar-v1, ranking (threshold 0)", arRanking.metrics),
      toMarkdown(
        `golden-set-ar-v1, pipeline (threshold ${T})`,
        arPipeline.metrics,
      ),
      toMarkdown(
        "golden-set-v0 English, ranking (threshold 0)",
        enRanking.metrics,
      ),
      toMarkdown(
        `golden-set-v0 English, pipeline (threshold ${T})`,
        enPipeline.metrics,
      ),
    ];

    const sweep: string[] = [
      "| threshold | ar recall | ar answered | ar unanswerable FP | en answered | en unanswerable FP |",
      "|---|---|---|---|---|---|",
    ];
    for (const t of [0.1, 0.15, 0.2, 0.25, 0.3, 0.35, 0.45, 0.65]) {
      const ar = (await evaluate(arabicKb, arabic.cases, t)).metrics;
      const en = (await evaluate(englishKb, englishCases, t)).metrics;
      sweep.push(
        `| ${t} | ${pct(find(ar, "answerable (all)").recallAtK)} | ${pct(find(ar, "answerable (all)").answered)} | ${pct(find(ar, "unanswerable").falsePositive)} | ${pct(find(en, "answerable (all)").answered)} | ${pct(find(en, "unanswerable").falsePositive)} |`,
      );
    }
    report.push(`### Threshold sweep (pipeline)\n${sweep.join("\n")}`);
    report.push(
      `### Misses, ranking (threshold 0)\n${arRanking.misses.join("\n")}`,
      `### Misses, pipeline (threshold ${T})\n${arPipeline.misses.join("\n")}`,
    );
    // Tables for the README / PR; reports/ is git-ignored.
    mkdirSync(REPORT_DIR, { recursive: true });
    writeFileSync(
      resolve(REPORT_DIR, "retrieval-eval.md"),
      `${report.join("\n\n")}\n`,
    );

    const belowFloor: string[] = [];
    for (const [category, floor] of Object.entries(RANKING_FLOORS)) {
      const row = find(arRanking.metrics, category);
      if (row.recallAtK < floor.recall) {
        belowFloor.push(
          `${category} recall ${row.recallAtK} < ${floor.recall}`,
        );
      }
      if (row.mrr < floor.mrr) {
        belowFloor.push(`${category} MRR ${row.mrr} < ${floor.mrr}`);
      }
    }
    expect(belowFloor).toEqual([]);
    const arAnswerable = find(arPipeline.metrics, "arabic answerable");
    expect(arAnswerable.recallAtK).toBeGreaterThanOrEqual(
      PIPELINE_FLOOR_AR.recall,
    );
    expect(arAnswerable.mrr).toBeGreaterThanOrEqual(PIPELINE_FLOOR_AR.mrr);
    expect(arAnswerable.answered).toBeGreaterThanOrEqual(
      PIPELINE_FLOOR_AR.answered,
    );
    expect(
      find(arPipeline.metrics, "unanswerable").falsePositive,
    ).toBeLessThanOrEqual(PIPELINE_FLOOR_AR.maxFalsePositive);

    const enRank = find(enRanking.metrics, "english v0");
    const enPipe = find(enPipeline.metrics, "english v0");
    expect(enRank.recallAtK).toBeGreaterThanOrEqual(ENGLISH_FLOOR.recall);
    expect(enRank.mrr).toBeGreaterThanOrEqual(ENGLISH_FLOOR.mrr);
    expect(enPipe.answered).toBeGreaterThanOrEqual(ENGLISH_FLOOR.recall);
    expect(
      find(enPipeline.metrics, "unanswerable").falsePositive,
    ).toBeLessThanOrEqual(ENGLISH_FLOOR.maxFalsePositive);
  }, 180_000);
});
