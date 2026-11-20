---
name: "Upgrade mission Stage 0 — repository audit, feature matrix, roadmap & ADR plan"
id: "ISSUE-120"
labels: ["epic:upgrade-mission", "agent-ready", "production-grade", "priority:high"]
depends_on: []
assignees: ["agent"]
milestone: "v1.0-readiness"
github: ""
---

# ISSUE-120 — Stage 0: full repository audit & upgrade roadmap

> **Status: CLOSED (deliverable).** The user's Product & Engineering Upgrade
> Mission ("competitive with Chatbase") mandates a Stage-0 audit before any
> implementation. Executed by 3 parallel read-only audit agents —
> **A: AI intelligence** · **B: product capabilities** · **C: infrastructure
> & security** — each returning an evidence-backed feature matrix (file
> paths verified against code, not docs). This file is the synthesized
> deliverable: architecture assessment, existing-vs-missing matrix, tech
> debt & security assessment, roadmap, recommended ADRs, dependency plan,
> and the issue breakdown the mission demands. First implementation slice:
> ISSUE-121 (same window).

## 1. Architecture assessment

Modular monolith, single Next.js 16 app — **correct shape for this stage**
(mission's own "no premature microservices" rule). Layers are clean:

| Layer | State | Evidence |
|---|---|---|
| Tenant/security core | **Strong** | `guard.ts` 172 call sites; org resolved server-side only; every query orgId-scoped (no-SQLite-RLS compensated app-side, pinned by 20-case tenant-isolation suite); cookie-only sessions (D30) w/ 90d absolute cap; CSRF same-origin; 2FA TOTP encrypted |
| AI engine | **Working but shallow** | single sparse TF-IDF (no IDF!) retrieval; provider adapter exists (zai + openai, breaker/retry) but `summary.ts` bypasses it; `Agent.model/temperature` stored+validated but never applied; no eval harness |
| Product surface | **Broad** | inbox/takeover/notes/summaries/suggested-replies, leads, appointments, CSAT thumbs, analytics, WhatsApp inbound+sim, billing sandbox, onboarding, notifications, audit, retention, Mission Control |
| Infra | **Honest sandbox tier** | SQLite+WAL (no migrations — `db:push`), no job queue (inline ingestion, `after()` turns), no outbox (fire-and-forget webhooks), Sentry+structured logs but no metrics/traces, D22 backups (drilled, cadence doc-only) |

**Verdict: preserve.** No rewrites, no technology swaps without ADR —
exactly the mission's rule. The gaps are additive.

## 2. Existing vs missing matrix (abridged — full evidence in audit transcripts)

| Mission capability | Status | Notes |
|---|---|---|
| Agent create/train/publish | ✅ | + AgentVersion snapshots; **rollback/diff UI missing** |
| Knowledge & RAG | ⚠️ | TEXT/FAQ/URL+crawl only (no file upload); TF-only scoring (no IDF/BM25/rerank); sync ingestion; Arabic normalization strong; citations ✅ |
| Website chat | ✅ | widget.js + share page, SSE streaming |
| WhatsApp Cloud API | ⚠️ | inbound+HMAC+idempotency+sim ✅; outbound blocked (Meta approval — external) |
| Shared inbox & takeover | ✅ | labels/priorities/teams/round-robin **missing**; assignment = self only |
| AI procedures & actions | ⚠️ | directive system ([[LEAD]]/[[APPT]]/[[ESCALATE]]) + keyword HTTP actions; no procedures engine (conditionals, retries, approval) |
| Interactive widgets | ❌ | text+markdown only; capture lives in inbox pane, not in-chat cards |
| Leads/appointments | ✅ | CRUD+status flows+export+webhooks; no assign-to-member UI |
| Testing & evaluation | ❌ | playground only; no datasets/regression/groundedness/latency tracking |
| Backstage AI ops assistant | ❌ | Mission Control is deterministic dashboard, no LLM |
| MCP | ❌ | nothing |
| Billing & metering | ✅ | entitlements, ledger, sandbox/live truth; no invoices/reconciliation (ZATCA blocked — external) |
| Analytics | ⚠️ | volume/escalation/CSAT/leads/usage ✅; **FRT ❌**, staff performance ❌, retrieval failures ❌; measured-vs-estimated labels good |
| Arabic-first | ✅ | RTL everywhere, normalization, fusha, bilingual expansion; CSAT+summaries AR |

## 3. Top technical debt & security risks (ranked, from audits)

**Debt:** (1) lexical retrieval w/o IDF + O(corpus) scan; (2) `summary.ts`
provider bypass; (3) dead `Agent.model/temperature` config surface; (4) no
eval harness → AI changes unverifiable; (5) no job queue/outbox; (6) no
migrations; (7) TASKS.md claims PDF/DOCX parsers that don't exist
(**honesty violation — fixed in ISSUE-121**).

**Security:** (1) backup bundles carry secrets unencrypted; (2) audit log
not tamper-evident, dies with org cascade; (3) dashboard embeddable by
default (preview-panel tradeoff, opt-in exists); (4) per-instance
rate-limit/replay state under horizontal scale; (5) plaintext-passthrough
when AUTH_SECRET absent. None block Stage-2 work; all scheduled below.

## 4. Roadmap (mission stages → issues)

| Issue | Scope | Stage |
|---|---|---|
| **121 (now)** | AI foundation: summary→adapter fix, agent temp/model wiring, BM25+IDF retrieval, retrieval eval harness, AI-layer doc honesty | 1+2 |
| 122 | Inbox collaboration v1: labels + priorities + assign-to-member | 3 |
| 123 | Analytics truth: first-response-time, appointment funnel, per-staff table, retrieval-failure counter | 4 |
| 124 | Agent version rollback + diff UI (data exists) | 4 |
| 125 | Knowledge-gap mining: INSUFFICIENT_INFO aggregation → unanswered-questions surface | 2 |
| 126 | Procedures engine v1: reusable, conditional steps, validation, retries, approval gate | 2 |
| 127 | Interactive in-chat cards v1: schema-driven lead form / booking confirmation / product card (safe rendering, RTL) | 3 |
| 128 | Durable job queue + transactional outbox (SQLite-backed v1) | 1 |
| 129 | Knowledge file ingestion v1 (TXT/MD/CSV + PDF/DOCX) + async pipeline (rides 128) | 2 |
| 130 | Backstage AI ops assistant v1 (permissions, approval, audit) | 4 |
| 131 | MCP server (permission-scoped tools) | 4 |
| 014/015 (open) | Postgres+pgvector / object storage — external provisioning gates | 5 |
| 029 (open) | PDPL legal sign-off before compliance claims | 5 |
| — | Backup encryption-at-rest, audit hash-chaining, Redis live drill, load re-run, billing reconciliation | 5 |

**Deferred with justification** (mission §3): Redis/BullMQ (D31 async pair
exists; queue v1 is SQLite-backed — swap when multi-node), Langfuse/OTel
(Sentry + structured logs now; add with Backstage 130), Vercel AI SDK
(adapter already provides the same abstraction).

## 5. Recommended ADRs

- **D36 (written with ISSUE-121):** BM25+IDF lexical retrieval now; the
  eval-harness-first law (no retrieval/model change lands without golden-set
  evidence); pgvector swap criteria (corpus >50k chunks OR eval shows lexical
  recall ceiling).
- D37 (with 126): procedures safety model — validated steps, approval gate,
  execution audit.
- D38 (with 128): queue/outbox contract, DLQ, at-least-once semantics. [Renumbered: the roadmap's "128" slot shipped as ISSUE-126 — tracker next-free IDs win over roadmap table numbers; recorded in the 126 index row.]
- D39 (with 014): Postgres migration runbook (migrations baseline first,
  cut-over second).

## 6. Dependency & migration plan

No blocking external deps for issues 121–128. Ingestion format parsers
(129) need a dependency decision (pdf-parse/mammoth weight vs. serverless
constraints — ADR at implementation time). Postgres path stays behind 014
(staging). Sandbox laws hold: never `bun run build` here, vitest-only.

## 7. Audit corrections landed with this issue

- `issues/open/014` "21 models" → 22.
- `docs/security-threat-model.md` §7 stale claims (raw session token —
  removed in D30; `src/middleware.ts` → `src/proxy.ts` ISSUE-119).
- TASKS.md SLICE-C parser claim + schema comment → moved to ISSUE-121 (AI
  layer scope).

## Verification

- Audit method: 3 parallel read-only agents, cross-checked against
  `bun run verify` baseline (397/2 todo), `mission/state.json` (no drift),
  tracker PASS (119 rows at audit time).
- This issue changes documentation only — no code paths touched.
