# Relluma — Operational Runbooks & Observability Guide

**Version:** 1.0.0-draft  
**Date:** 2026-11-05  
**Status:** Approved for Phase 0 Review

---

## 1. Observability Stack & Telemetry

Relluma integrates telemetry into the `@workspace/monitoring` and `@workspace/shared/logger` pipelines:

```
[Application Events] ──► Pino Structured JSON Logs ──► stdout / CloudWatch / Datadog
[AI Span Traces]     ──► OpenTelemetry Collector   ──► Langfuse / Sentry Tracing
[Operational Metrics]──► Prometheus / StatsD      ──► Grafana Dashboard
```

### Key Operational Metrics & OpenTelemetry Instrumentation

All AI interactions and vector retrieval operations emit OpenTelemetry (OTEL) standard spans:

| Span Name            | Target Component            | Tracked Attributes & Metrics                                                                                                                   | Target SLA / Threshold             |
| :------------------- | :-------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------- | :--------------------------------- |
| `vector.retrieve`    | Qdrant Hybrid Search        | `db.system: qdrant`, `retrieval.duration_ms`, `matches.count`, `scores.max_dense`, `scores.max_rrf`                                            | < 150ms (p95)                      |
| `model.generate`     | Vercel AI SDK Gateway       | `gen_ai.system`, `gen_ai.request.model`, `latency.ttft_ms`, `gen_ai.usage.input_tokens`, `gen_ai.usage.output_tokens`, `gen_ai.usage.cost_usd` | TTFT < 800ms (p95), Total < 3500ms |
| `guardrail.evaluate` | Grounding & Refusal Guard   | `guardrail.grounded`, `guardrail.refusal_reason`, `guardrail.threshold_evaluated`                                                              | Refusal rate: 5–15% baseline       |
| `tool.mcp.execute`   | Controlled MCP Tool Adapter | `mcp.tool_name`, `mcp.duration_ms`, `mcp.status`, `mcp.permission_verified`                                                                    | < 1,000ms                          |
| `error.record`       | Exception Handler           | `error.type`, `error.message`, `http.status_code`, `workspace_id`                                                                              | Error rate < 0.1%                  |

### OpenTelemetry Collector & Langfuse Export Configuration

- Telemetry is batched and asynchronously exported via OTLP/gRPC to Langfuse and monitoring backends without introducing latency on client SSE streams.
- Client-side redaction middleware strips credit card numbers, email addresses, and phone numbers before exporting trace spans.
- Token costs are dynamically computed at the span conclusion using the pricing matrix in `@workspace/billing`.

---

## 2. Operational Runbooks

### Runbook 1: Ingestion Job Failures / Dead Letter Processing

- **Symptom:** Source status stuck in `failed` or `indexing` for > 15 minutes.
- **Triage Steps:**
  1. Inspect `ingestion_job` record in database for `error_message` and `attempts`.
  2. If error is `DoclingTimeout` or `MemoryLimitExceeded`: Check source file page count and file size in S3.
  3. If corrupt PDF/file signature: Notify workspace admin with actionable validation failure notice.
  4. To replay job safely:
     ```sql
     UPDATE ingestion_job SET status = 'queued', attempts = 0 WHERE id = 'job_...';
     ```

### Runbook 2: Upstream AI Model Outage / 503 Provider Degraded

- **Symptom:** Spike in chat generation timeouts or HTTP 502/503 errors from Model Gateway.
- **Triage Steps:**
  1. Model Gateway automatically catches 5xx errors from OpenAI.
  2. Failover logic shifts execution to secondary model provider (e.g. Anthropic `claude-3-5-haiku` or Google Gemini).
  3. If all providers degraded, system falls back to immediate polite human escalation:
     _"Our automated assistant is temporarily experiencing delays. Connecting you with our team now."_

### Runbook 3: Abuse & Distributed Rate Limit Triggering

- **Symptom:** Single IP or malicious session flooding `/api/widget/chat`.
- **Triage Steps:**
  1. Automated rate limiter triggers HTTP 429 (`Too Many Requests`) with `Retry-After: 60`.
  2. If flood persists, edge firewall drops requests at the CDN layer.
  3. Operator can temporarily pause the affected agent from the Agent Studio dashboard (`status = 'paused'`).

## 3. Tax invoices (ZATCA phase 1 format)

> **Review required before real use.** This code generates invoices in the
> ZATCA phase 1 (generation) format. It is not a compliance certification. An
> accountant or ZATCA must review the invoices, the numbering and the seller
> details before invoices are issued to real customers.

**Off by default.** Invoicing runs only when the platform seller profile is
complete. While it is off, payments work as before and nothing is generated.
The super-admin home page (`/admin`) shows whether invoicing is on and which
variables are missing; the API and worker also log one warning line.

Set these on the web app **and** the worker (they share the settlement path):

| Variable                      | Required | Rule                                                    |
| ----------------------------- | -------- | ------------------------------------------------------- |
| `ZATCA_SELLER_NAME_AR`        | yes      | legal name in Arabic (must contain Arabic)              |
| `ZATCA_SELLER_VAT_NUMBER`     | yes      | 15 digits                                               |
| `ZATCA_SELLER_ADDRESS_LINE_1` | yes      | national address in Arabic (building, street, district) |
| `ZATCA_SELLER_CITY`           | yes      | city                                                    |
| `ZATCA_SELLER_POSTAL_CODE`    | yes      | 5 digits                                                |
| `ZATCA_SELLER_NAME_EN`        | no       | English legal name                                      |
| `ZATCA_SELLER_CR_NUMBER`      | no       | commercial registration, 10 digits                      |
| `ZATCA_SELLER_ADDRESS_LINE_2` | no       | extra address line                                      |
| `ZATCA_INVOICE_PREFIX`        | no       | `A-Z 0-9 -`, up to 12 chars; default `INV`              |

How it works:

- **One invoice per confirmed payment**, written in the same database
  transaction as the payment's `payment_event` (type `confirmed`) row, by the
  webhook or the reconciliation job, whichever settles it first. Unique on the
  ledger row id and on the provider payment id.
- **Prices include VAT.** The configured plan price is the amount charged. Net
  = round(total / 1.15) to the nearest halala, VAT = total - net
  (`packages/api/src/modules/billing/zatca/vat.ts`).
- **Numbering** is gapless and strictly increasing per seller VAT number: a
  counter row (`tax_invoice_counter`) is incremented under a row lock in the
  invoice's own transaction, so a rollback never uses a number. Changing the
  VAT number starts a new sequence; changing the prefix does not.
- **Immutable.** There is no update or delete path in code, and database
  triggers reject `UPDATE`/`DELETE` on `tax_invoice` and `tax_invoice_line`,
  and a line insert for an invoice issued in an earlier transaction.
  Invoices survive the deletion of the workspace. (`TRUNCATE`, used only by
  the local `db:reset` script, is not blocked.)
- **QR**: Base64 of the 5-tag TLV (seller name in Arabic, VAT number, issue
  time `YYYY-MM-DDTHH:mm:ssZ`, total with VAT, VAT total), checked against
  ZATCA's published example. Rendered as an SVG image on the invoice page.
- **Viewing**: Billing settings > Invoices (workspace owners and admins). The
  invoice page is printable; "print to PDF" from the browser is the PDF path
  for now.

Not built (follow-ups): credit notes for refunds and voids (#144); phase 2
Fatoora integration (XML, cryptographic stamp, reporting/clearance) behind the
`getFatooraReporter` seam in `zatca/phase2.ts`; a generated PDF file; buyer VAT
number and address fields on the workspace; standard (B2B) tax invoices.
ZATCA allows a simplified invoice for a B2B sale only below SAR 1,000, so
business customers paying more need a standard tax invoice (#144 decision).
