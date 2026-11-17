# ADR-009: AI Observability, Tracing & Prompt Management Architecture

## Status

Proposed (Subject to Phase 0 Human Review)

## Context & Purpose

Customer AI platforms require deep visibility into token consumption, prompt iterations, retrieval relevance scores, generation latencies, and user feedback. Standard application loggers (e.g. Pino) capture request-response lines, but lack specialized AI tracing graphs (visualizing query -> retrieved chunks -> LLM completion). We must select and bound an AI observability architecture.

## Current Repository Capability

TurboStarter Core includes Pino logger in `@workspace/shared/logger` and error reporting via Sentry in `@workspace/monitoring`. It does not include an AI tracing engine.

## Options Considered

1. **Option A: Pure PostgreSQL custom logging tables.**
   - _Pros:_ Zero external tools.
   - _Cons:_ Lacks trace visualization, span waterfall graphs, prompt version diffs, and RAG evaluation dashboards.
2. **Option B: Langfuse Integration via Product-Owned Adapter (Recommended).**
   - _Pros:_ Open-core MIT license; purpose-built for LLM applications; visual span waterfalls; prompt management with versioned IDs; tracks token costs, latency, and feedback scores; supports OpenTelemetry export.
   - _Cons:_ Requires running a Langfuse container or using Langfuse Cloud in staging/production.
3. **Option C: Proprietary Closed SaaS (e.g. Helicone or Portkey).**
   - _Pros:_ Fully hosted.
   - _Cons:_ Proprietary data capture, recurring vendor cost, potential data sovereignty issues.

## Architecture Decision

Adopt **Option B**:

- Define `ITraceProvider` in `@workspace/api/src/modules/core/contracts/trace-provider.ts`.
- Implement `LangfuseTraceAdapter` dispatching spans to Langfuse via standard OpenTelemetry exporters.
- Implement `ConsoleTraceAdapter` for lightweight local development without running external services.

## Privacy & Security Controls

- **PII Redaction:** `ITraceProvider` scrubs sensitive customer data (email addresses, credit card patterns, social security numbers) before emitting spans.
- **Tenant Scope:** Every trace span tags `workspace_id` and `agent_id` for tenant-scoped analytics.

## Evaluation

- **Compatibility:** Excellent. OpenTelemetry standard supported by Node.js.
- **Maintenance Status:** Langfuse is actively maintained with major community adoption.
- **License:** MIT Core.
- **Cost & Operational Burden:** Self-hostable via Docker Compose in staging.

## Decision & Recommendation

Adopt **Option B**: Integrate Langfuse behind the product-owned `ITraceProvider` adapter.

## Required Approval

Human review required prior to Phase 1 implementation.
