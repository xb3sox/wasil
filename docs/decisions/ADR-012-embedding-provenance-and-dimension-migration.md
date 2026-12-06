# ADR-012: Embedding Provenance & Stored-Dimension Migration

## Status

Proposed (2026-12-05). Issue #199 stays open until steps 2 and 3 land; they need a DB migration and the owner's approval.

## Context

Vectors are only comparable with query vectors from the same embedding space. `data_source` records `embedding_model` and `embedding_dimensions`; `document_chunk.embedding` is fixed at `vector(1536)`. Switching `AI_EMBEDDING_PROVIDER` (offline ↔ openai), `AI_BASE_URL` or the model can leave vectors queried with another model: grounding gets silently worse. A 1,024- or 3,072-dimension model cannot be used at all.

## Decision

1. **Provenance by model name (done, no schema change).** A ready source is usable only when its `embedding_model` equals `expectedSourceEmbeddingModel()` (`packages/api/src/modules/ai/provider.ts`): `deterministic-test-1536` offline, else the model ingestion would index it with.
   - Ingestion reuses vectors (unchanged content, duplicate content) only on a match.
   - Retrieval refuses to query (409 `knowledge.embedding_provenance_mismatch`) unless every ready source of the agent with chunks carries the one model the query is embedded with. Each source being servable on its own is not enough (for example a 3-large source next to a 3-small one). Re-index or migrate first.
   - A new source inherits the agent's current model (its latest ready source with chunks) instead of the column default, so it is indexed in the same space.
   - Migration in offline mode only accepts `deterministic-test-1536`, so lexical vectors never carry a live model name.
   - Startup keeps refusing an `AI_EMBEDDING_DIMENSIONS` other than the stored column.
2. **Endpoint provenance (migration).** Add `data_source.embedding_provider` (`offline` | `openai`) and `embedding_endpoint` (normalised `AI_BASE_URL` host, never a key). Backfill: `offline` for `deterministic-test-1536`, else `openai` + `api.openai.com`. Compare all three (provider, endpoint, model) plus dimension in the same two places as step 1.
3. **Different stored dimension (migration, per agent, resumable).**
   1. Add a nullable column sized to the new model (for example `embedding_v2 vector(1024)`) and the new dimension in config behind a "migrating" flag; the startup check accepts the old or new size only during the flag.
   2. Re-embed every chunk per agent in batches (`EMBEDDING_BATCH_SIZE`), reserving spend before each billable batch (`createEmbeddingMeter`, `ai_cost_event`) and checkpointing progress per source; ingestion writes both columns while the flag is on.
   3. Build the HNSW index on the new column `CONCURRENTLY`; switch retrieval to it once every source of every agent is done.
   4. Drop the old column and its index, rename the new column, clear the flag; the startup check is again an exact match.

## Consequences

- An agent whose sources came from another provider stops answering from knowledge until re-indexed, instead of answering from wrong neighbours.
- Steps 2 and 3 are tracked as follow-ups; they touch the schema and need the owner.
