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
