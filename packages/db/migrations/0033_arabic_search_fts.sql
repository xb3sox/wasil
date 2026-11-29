-- Arabic-aware full-text search (#43 slice 1).
-- One normaliser, used by BOTH the stored chunk vector (generated column below)
-- and the query builder kb_search_query(), so index and query cannot drift.
-- Pure SQL over pg_catalog only: works on the stock pgvector/pg18 image.

-- Fold spelling variants: lowercase Latin, drop tashkeel (U+064B-U+065F,
-- U+0670) and tatweel (U+0640), unify alef/hamza forms, ى→ي, ة→ه, ؤ→و,
-- ئ→ي, and map Arabic-Indic and Eastern Arabic-Indic digits to 0-9.
CREATE OR REPLACE FUNCTION kb_search_normalize(input text) RETURNS text
LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT AS $$
  SELECT pg_catalog.translate(
    pg_catalog.regexp_replace(pg_catalog.lower(input), '[ً-ٰٟـ]', '', 'g'),
    'أإآٱىةؤئ٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹',
    'اااايهوي01234567890123456789'
  )
$$;--> statement-breakpoint

-- Conservative attached-prefix handling: the original word is KEPT and the
-- stripped form is appended next to it, so a wrong strip only adds a
-- variant and never destroys a word. Article forms (ال، وال، بال، كال، فال،
-- لل، وبال …) need at least 2 letters left; single-letter prefixes
-- (و ف ب ل ك) need at least 3, so short words such as بيت، كم، ورد stay whole.
CREATE OR REPLACE FUNCTION kb_search_expand_prefixes(input text) RETURNS text
LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT AS $$
  SELECT pg_catalog.regexp_replace(
    pg_catalog.regexp_replace(
      input,
      '(^|[^ء-ي])(وبال|فبال|وكال|فكال|ولل|فلل|وال|فال|بال|كال|لل|ال)([ء-ي]{2,})',
      '\1\2\3 \3',
      'g'
    ),
    '(^|[^ء-ي])([وفبلك])([ء-ي]{3,})',
    '\1\2\3 \3',
    'g'
  )
$$;--> statement-breakpoint

-- Chunk vector: `simple` (no stemming, no stop words) over the normalised,
-- prefix-expanded text at weight A, plus `english` stems of the non-Arabic
-- text at the default weight D so English plurals/inflections still match.
CREATE OR REPLACE FUNCTION kb_search_document(input text) RETURNS tsvector
LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT AS $$
  SELECT pg_catalog.setweight(
      pg_catalog.to_tsvector('pg_catalog.simple'::regconfig, public.kb_search_expand_prefixes(public.kb_search_normalize(input))),
      'A'
    )
    || pg_catalog.to_tsvector(
      'pg_catalog.english'::regconfig,
      pg_catalog.regexp_replace(public.kb_search_normalize(input), '[؀-ۿ]+', ' ', 'g')
    )
$$;--> statement-breakpoint

-- Query: the same lexemes as kb_search_document(question), minus Arabic
-- (MSA + Gulf dialect) and English function words, OR-ed together so a
-- question only needs to share content words with a chunk; ts_rank_cd then
-- ranks by how many matched and how close they are. NULL when nothing is left.
CREATE OR REPLACE FUNCTION kb_search_query(input text) RETURNS tsquery
LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT AS $$
  SELECT pg_catalog.string_agg(
      '''' || pg_catalog.replace(pg_catalog.replace(lexeme, '\', '\\'), '''', '''''') || '''',
      ' | '
    )::tsquery
  FROM pg_catalog.unnest(pg_catalog.tsvector_to_array(public.kb_search_document(input))) AS lexeme
  WHERE (pg_catalog.length(lexeme) > 1 OR lexeme ~ '^[0-9]$')
    AND lexeme <> ALL (ARRAY[
      'في','من','الي','علي','عن','هل','ما','ماذا','هذا','هذه','ذلك','التي','الذي',
      'او','ان','كان','يكون','مع','كل','بعد','قبل','عند','عندما','حتي','اذا','لا',
      'لم','لن','قد','هو','هي','هم','انت','انتم','نحن','ايضا','كما','بين','ليس',
      'به','له','بها','لها','يمكن','يرجي','اريد','مرحبا','شكرا','لو','انا','يا',
      'وش','ايش','شو','وين','متي','كيف','ليش','كم','ابغي','ابي','ودي','فيه',
      'عندكم','عندك','اللي','اقدر','اسوي','ممكن','لازم','بس','شي',
      'the','a','an','is','are','was','were','be','been','to','of','in','on','at',
      'for','with','and','or','but','if','then','when','what','which','who',
      'this','that','these','those','it','its','as','by','from','do','does','did',
      'can','could','should','would','will','have','has','had','i','you','we',
      'they','your','my','our','me','us','how','much','many','there','any','please'
    ]::text[])
$$;--> statement-breakpoint

-- Rebuild the generated column. Adding a STORED generated column rewrites
-- document_chunk under an ACCESS EXCLUSIVE lock and computes the new vector for
-- every existing chunk: that rewrite IS the backfill (no app code, idempotent
-- functions). Fine for the beta data volume (thousands of chunks, seconds); a
-- large table would need a nullable column, batched UPDATEs and
-- CREATE INDEX CONCURRENTLY instead.
ALTER TABLE "document_chunk" drop column "fts";--> statement-breakpoint
ALTER TABLE "document_chunk" ADD COLUMN "fts" "tsvector" GENERATED ALWAYS AS (kb_search_document(content)) STORED;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "document_chunk_fts_gin_idx" ON "document_chunk" USING gin ("fts");
