---
name: "AI foundation slice — BM25/IDF retrieval, eval harness, provider-adapter fix, agent params"
id: "ISSUE-121"
labels: ["epic:upgrade-mission", "agent-ready", "production-grade", "priority:high"]
depends_on: ["ISSUE-120"]
assignees: ["agent"]
milestone: "v1.0-readiness"
github: ""
---

# ISSUE-121 — AI foundation: retrieval quality, evaluation, provider correctness

> **Status: CLOSED.** First implementation slice of the upgrade mission
> (ISSUE-120 roadmap). Targets the audit's top-4 AI-layer findings in one
> vertical, test-first per the mandatory workflow. ADR: **D36**.

## Changes

### 1. BM25/IDF retrieval (D36) — `src/lib/server/rag.ts`
- `tfidf-v1` (L2-normalized TF + cosine, **no IDF**) → `bm25-v1` (**Okapi
  BM25**, k1=1.2, b=0.75, probabilistic IDF ≥ ln(1), Lucene-style unique
  query terms). Chunk vectors: raw integer TF maps; `terms` column = BM25
  doc length. Pure scoring core `bm25Scores()` exported for the harness.
- `retrieve()`: BM25 over cached chunks; `minScore` default 0.06→**0.3**
  (BM25 scale: 0 = no overlap, ~0.2–0.4 = common-term noise, ≥1 = rare-term
  match); chat-engine call updated; `cosine()` now a TRUE cosine (kept as
  the legacy-comparison primitive).
- `citationsOf()`: score normalized `s/(s+1)` — the citation chip renders
  "تطابق X%" and would have shown >100% under raw BM25.
- `BILINGUAL_EXPANSION` exported (harness must score with the EXACT
  production query pipeline).
- Schema: `embeddingModel` default → `bm25-v1` (db:push applied); comment
  updates. Live DB migrated: `POST /api/knowledge/reindex` → 8/8 chunks,
  integer-TF vectors + terms verified by direct SQLite inspection.

### 2. Retrieval eval harness — `tests/unit/retrieval-eval.test.ts` (26 tests)
- Golden corpus: 10 docs (Arabic perfume store = demo domain).
- 17 golden queries — MSA, Saudi/Gulf dialect (وش/وين/أبغى), tashkeel +
  tatweel stress, EN→AR via bilingual expansion, EN direct — **17/17
  hit@1**. 3 must-MISS queries (out-of-domain AR/EN + adjacent trap) →
  threshold blocks all (no hallucinated grounding).
- BM25 core pins (empty inputs, zero on non-match, rare-beats-common at
  equal tf/length — the IDF law).
- Before/after: reconstructed legacy TF-cosine scorer — BM25 hit@1 ≥ legacy
  across the set + an **engineered IDF trap** (loyalty doc lures via عطور
  ×4; query "وش وضع الضمان مع العطور؟" — legacy picks loyalty, BM25 picks
  warranty via df=1 ضمان).

### 3. Provider-adapter fix — `src/lib/server/summary.ts`
- Was: direct `zai()` SDK call — bypassed `ai-provider.ts`, so
  `AI_PROVIDER=openai` broke summaries/suggested-replies (sandbox SDK hit
  with no breaker/retry/timeouts). Now: `chatCompleteStream()` non-streaming
  through the one adapter. Redundant `zai()` accessor in `ai.ts` deleted.

### 4. Agent generation params — `src/lib/server/ai.ts` + `ai-provider.ts`
- `Agent.temperature`/`Agent.model` were stored + publish-validated but
  NEVER read (hardcoded 0.7) — a silent no-op config surface. Now:
  `generationParams()` (temperature clamped 0–2, fallback 0.7; "auto" →
  global model; concrete model forwarded, honored by OpenAI-compatible
  providers, documented as ignored by the zai sandbox SDK). Existing agents
  move 0.7 → stored 0.4 — the value the wizard always displayed; better
  groundedness for support answers.

### 5. Honesty/doc fixes (audit findings)
- TASKS.md SLICE-C: pdf-parse/mammoth claim removed (file upload = ISSUE-015
  open); pipeline line updated to BM25 + harness pointer.
- `prisma/schema.prisma` type comment → actual creatable types.
- `docs/security-threat-model.md` §7: D30 token row resolved; middleware→
  proxy path refs.
- `issues/open/014`: 21 → 22 models.

## Verification

- `bun run verify` → **423 passed / 2 todo** (baseline 397 + 26 new), tsc
  clean, lint 0 errors, pre-commit gate green.
- Live DB migration verified (SQLite inspection: all chunks `bm25-v1`).
- Browser QA (agent-browser): landing AR renders (`ar/rtl`, no overflow);
  **widget golden path AR** — "كم سعر الشحن داخل الرياض؟" → grounded
  "رسوم الشحن داخل الرياض هي 20 ريالًا، والتوصيل خلال 24 ساعة… مجانيًا"
  with inbox citations "[1] هل الشحن مجاني؟ [2] سياسة الشحن والتوصيل …+3";
  **widget golden path EN** — "how much is shipping to my address in
  Riyadh?" → grounded "20 SAR, delivery within 24 hours, free over 300"
  (bilingual expansion + BM25 end-to-end). Zero page errors, zero console
  errors. Evidence: `audit/issue-121-{landing-ar-1440, widget-ar-bm25-golden,
  widget-en-expansion, inbox-citation-bm25, inbox-citations-ar}.png`.

## Notes

- Behavior change (intended, documented): existing agents' turns now run at
  their stored temperature (0.4) instead of hardcoded 0.7.
- Dev-server watchdog restarted once during the window (verify-suite memory
  churn — known D18 pattern, recovery ~2min, no action needed).
- Next per roadmap (ISSUE-120 §4): 122 inbox collaboration · 123 analytics
  truth · 125 knowledge-gap mining · 128 queue+outbox.
