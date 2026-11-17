CREATE INDEX IF NOT EXISTS "document_chunk_fts_gin_idx" ON "document_chunk" USING gin ("fts");
