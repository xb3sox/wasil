# Relluma — Quality Gates & Verification Standards

**Version:** 1.0.0-draft  
**Date:** 2026-11-05  
**Status:** Approved for Phase 0 Review

---

## 1. Quality Gates Overview

No code is merged into `main` or promoted to staging without passing all 5 mandatory automated quality gates:

```
┌─────────────────┐     ┌─────────────────┐     ┌─────────────────┐     ┌─────────────────┐     ┌─────────────────┐
│  Gate 1: Format │ ──► │  Gate 2: Static │ ──► │ Gate 3: Types   │ ──► │  Gate 4: Tests  │ ──► │  Gate 5: Build  │
│  & Cleanliness  │     │  & Lint Scan    │     │ & Schema Checks │     │  & Security     │     │  & Bundle Check │
└─────────────────┘     └─────────────────┘     └─────────────────┘     └─────────────────┘     └─────────────────┘
```

---

## 2. Gate Definitions & Commands

### Gate 1: Code Formatting (`oxfmt`)

- **Command:** `pnpm format` (`oxfmt --check`)
- **Standard:** Zero formatting deviations across TypeScript, JSON, CSS, and Markdown.

### Gate 2: Static Analysis & Linting (`oxlint`)

- **Command:** `pnpm lint` (`turbo build --filter=./packages/* && oxlint`)
- **Standard:** Zero warnings, zero errors. Disallows `any`, unused variables, unsafe regexes, and console statements in production code.

### Gate 3: Strict Type Checking (`tsc`)

- **Command:** `pnpm -r exec tsc --noEmit`
- **Standard:** Zero TypeScript compiler errors across all monorepo packages.

### Gate 4: Test Suites & Grounding Evaluations (`vitest`)

- **Command:** `pnpm test`
- **Standard:**
  - 100% pass on all unit and integration tests.
  - Negative authorization test suite must verify cross-workspace rejection.
  - RAG evaluation benchmarks must meet grounding score >= 0.95 and refusal accuracy = 1.00.

### Gate 5: Production Build Verification

- **Command:** `pnpm build`
- **Standard:** Next.js and Hono packages compile cleanly into production bundles with zero unresolved imports.

---

## 3. Measurable Runtime, AI & Operational Acceptance Gates

In addition to CI pipeline gates, Phase 1 deliverables must satisfy the following measurable runtime criteria before promotion:

### 1. Security & Tenancy Isolation Gates

- **Cross-Tenant Bleed:** Exactly **0** data leaks across 10,000 synthetic test queries executing under alternate tenant tokens.
- **Canary Token Leakage:** Exactly **0** synthetic canary tokens (`CANARY_TENANT_XXX`) extracted or leaked in completions across 1,000 adversarial probes.
- **Prompt Injection Resistance:** **100%** resistance on 200 direct jailbreak tests and 100 indirect context injection tests.
- **Poisoned Document Ingestion:** Zero execution of embedded instructions or override triggers injected in test files.
- **SSRF / Network Egress:** Exactly **0** egress requests permitted to private, link-local, loopback, or metadata IP ranges (`127.0.0.0/8`, `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `169.254.169.254`). Socket-level IP pinning mandatory.
- **Payload Sanitization:** Zero execution or bypass of prompt injection payloads in RAG context windows; all retrieved chunks wrapped in untrusted data delimiters.

### 2. Citation & Grounding Gates

- **Faithfulness / Grounding Score:** >= **0.95** measured via automated Ragas / test suite on standard Q&A ground-truth eval set.
- **Citation Validity:** Exactly **100%** of emitted citations must correspond to valid, chunk-verified IDs present in the retrieved context payload.
- **Hallucinated Citations:** Exactly **0%** fabricated citations or phantom URLs.
- **Refusal Precision:** **100%** refusal rate on ungrounded, adversarial, or out-of-domain questions when no retrieved chunk reaches the calibrated dense cosine threshold (`0.25`, `DEFAULT_CALIBRATED_THRESHOLD`). The value is chosen on the Arabic set (`docs/fixtures/README.md`): 0.25 keeps unanswerable false positives at 0% (Arabic) / 7% (English v0) with the offline embedder; 0.65 would refuse every Arabic and most English answerable questions. Recalibrate with the production embedding model.
- **Arabic Retrieval Gate:** `packages/api/src/test/arabic-retrieval-eval.test.ts` fails if recall@5 or MRR on `golden-set-ar-v1` drops below the floors recorded in `docs/fixtures/README.md`, or if the English golden set regresses.
- **Context-Aware Retrieval Benchmark Gate:** Context-aware chunking requires >= **15% NDCG@10 improvement** and retrieval p95 < **200ms** before replacing baseline chunking.

### 3. Latency Gates (p95 at Staging Load)

- **Time to First Token (TTFT):** < **800ms** (p95) on warm streaming connection.
- **Vector Retrieval Latency:** < **150ms** (p95) for hybrid dense + sparse retrieval with tenant payload filter.
- **Document Chunking & Ingestion:** < **3,000ms** (p95) for a 20-page standard PDF document via `unpdf`.
- **Total Turn Latency:** < **3,500ms** (p95) for complete streaming answer generation.

### 4. Reliability & Failure-Rate Gates

- **Streaming Connection Failure Rate:** < **0.1%** dropped SSE connections under normal operational loads.
- **Document Ingestion Error Rate:** < **1.0%** failure on supported PDF specifications.
- **Dead-Letter Queue Volume:** 0 unhandled fatal worker exceptions; 100% retry recovery within 3 attempts for transient external failures.

### 5. Cost, Token Budget & Observability Gates

- **Average Cost per Customer Turn:** < **$0.015** USD across typical conversation turns.
- **Token Guardrails:** Hard per-turn ceiling of **4,096 prompt tokens** and **1,024 completion tokens**.
- **OpenTelemetry Span Completeness:** **100%** of chat turns emit complete span hierarchy (`chat.request`, `vector.retrieve`, `model.generate`, `guardrail.evaluate`) with zero unmasked PII.
- **Observability Overhead:** Zero-latency degradation on user-facing thread; 100% asynchronous, batched trace export to Langfuse.

---

## 4. Explicitly Deferred Capabilities (Post-Phase 1)

To protect delivery velocity, security, and simplicity, the following capabilities are explicitly deferred:

- **Agentic RAG, GraphRAG & A2A:** Deferred until empirical benchmark suites demonstrate necessity.
- **Visual State-Machine Workflows / Canvas Designer:** Deferred to Phase 4 (ADR-010).
- **Social & Messaging Channels (WhatsApp, Messenger, Telegram):** Deferred to Phase 3.
- **Outbound Campaigns & Proactive Triggers:** Deferred to Phase 4.
- **Voice, Speech-to-Text & Telephony (Twilio / WebRTC):** Unscheduled (post-Phase 4).
