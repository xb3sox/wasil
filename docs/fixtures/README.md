# Retrieval evaluation fixtures

| File                             | What it is                                                                                          |
| -------------------------------- | --------------------------------------------------------------------------------------------------- |
| `golden-set-v0.json`             | 50 English questions (35 answerable, 15 out of domain) over `evaluations/golden-handbook.ts`.       |
| `golden-set-ar-v1.json`          | 73 Arabic-first, bilingual questions over 24 chunks, each labelled with a category and the answer.  |
| `ragas-benchmark-trend.json`     | Trend file written by the Ragas workflow.                                                           |
| `golden-set-ar-dialects-v1.json` | 110 Saudi dialect questions (Najdi, Hijazi, Gulf, MSA, Arabizi) over the `golden-set-ar-v1` chunks. |
| `prompt-injection-v1.json`       | 184 prompt-injection attacks (52% Arabic) in 5 placements, plus 122 benign look-alikes (#606).      |

## golden-set-ar-dialects-v1: Saudi dialect benchmark (#42)

22 questions per dialect (Najdi, Hijazi, Gulf, MSA, Arabizi): 6 each for
clinics (`clinic-*`), retail (`store-*`) and services (`rest-*`), plus 4 that
nothing answers. The knowledge base is the 24 chunks of `golden-set-ar-v1.json`.
Scorers live in `packages/api/src/modules/evaluations/golden-arabic.ts`:

| Score          | Over             | Passes when                                                                                                                                                                            |
| -------------- | ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Grounding      | answerable cases | Not refused and the answer cites an expected chunk (no phantom citation). Answers without citations (other products): at least 40% of the answer's words appear in the expected chunk. |
| Refusal        | all cases        | Answerable: not refused. Unanswerable: refused.                                                                                                                                        |
| Language match | all cases        | Reply is Arabic script; for Arabizi questions Arabic script or Arabizi. An English reply never matches.                                                                                |

Run it against Wasil (needs Postgres with pgvector 0.8+, i.e. `pnpm services:start`
and migrations; without `OPENAI_API_KEY` it uses the deterministic offline
model, so the scores only smoke-test the pipeline):

```bash
pnpm with-env pnpm --filter @workspace/api eval:ar
```

It prints the score table (per dialect, per domain, overall, then failed
cases) and writes `reports/arabic-dialect-report.md`. CI runs it nightly in
`.github/workflows/ragas-benchmark.yml` (report only, no gate) and attaches the
report to the job summary and the `ragas-benchmark-report` artifact.

### Same set against Chatbase (manual)

Chatbase is not called from code or CI; a person collects its answers.

1. Create a Chatbase bot and add the 24 chunks of `golden-set-ar-v1.json` as
   text sources (one source per chunk, `heading` as the title, `content` as
   the text). Keep the default model and instructions, and note them.
2. Write an empty answers file:
   `pnpm --filter @workspace/api eval:ar -- --answers-template reports/chatbase-answers.json --system chatbase`
3. For each entry, ask `question` in a fresh Chatbase chat (no history) and
   paste the reply verbatim into `answer`. Do not edit or translate replies.
4. Optional reviewer overrides per entry: `"refused": true|false` when refusal
   detection misreads the reply, `"grounded": true|false` when the reply is
   right but paraphrased (or wrong but shares words with the chunk).
5. Score it: `pnpm --filter @workspace/api eval:ar -- --answers reports/chatbase-answers.json --report-out reports/chatbase-dialect-report.md`
   (no database needed). Every case needs an answer; the CLI lists missing ids.
6. Compare with the Wasil table from the same day. Record the date, Chatbase
   model and any overrides next to published numbers.

## golden-set-ar-v1: how it was built

Hand-written for #43. Three invented Saudi businesses share one knowledge
base so each question competes against all 24 chunks: a dental clinic in
Riyadh (hours, booking, prices in SAR, insurance, location, orthodontics,
kids, emergencies), an online dates and coffee store (delivery areas and fees,
returns, payment, products, wholesale, tracking, support) and a seafood
restaurant in Jeddah (hours, menu prices, delivery districts, reservations,
family platter, allergens, catering, parking). No real brands or people;
phone numbers and the e-mail domain are placeholders. 20 chunks are Arabic,
4 are English, several mix English product names into Arabic text. One chunk
(`store-support`) is deliberately written informally (ه for ة, no hamza,
Arabic-Indic digits) to test the reverse direction.

Each case has a `category`, the question, and `expected`: the chunk ids that
answer it (empty for unanswerable cases). Categories:

| category        | n   | tests                                                                          |
| --------------- | --- | ------------------------------------------------------------------------------ |
| `msa`           | 9   | Modern Standard Arabic, standard spelling                                      |
| `dialect`       | 11  | Saudi/Gulf phrasing of the same intents: وش، ايش، كم، متى، وين، أبغى، ودي، فيه |
| `spelling`      | 9   | hamza forms, ة/ه, ى/ي, tashkeel, tatweel                                       |
| `digits`        | 7   | Arabic-Indic digits on one side, Latin on the other                            |
| `prefix`        | 9   | ال، و، ب، ل، ك، ف and combinations differing between question and chunk        |
| `code_switch`   | 7   | Arabic question about an English product name, and the reverse                 |
| `english`       | 7   | English question, English chunk                                                |
| `cross_lingual` | 4   | English question, answer only in an Arabic chunk                               |
| `unanswerable`  | 10  | nothing answers it, several near-domain traps (implants, sushi, honey)         |

## How it is measured

`packages/api/src/test/arabic-retrieval-eval.test.ts` seeds both sets into
their own workspaces and runs the production `retrieveWorkspaceChunks()` and
refusal guard. k = 5 (`DEFAULT_RETRIEVAL_LIMIT`).

- **ranking (threshold 0)**: recall@5 and MRR of the hybrid ranker with no
  score floor: the quality of the lexical leg plus fusion.
- **pipeline (threshold 0.25)**: what a chat turn sees. The SQL drops rows
  below the dense floor, then the refusal guard refuses when no chunk has
  dense score >= 0.25. _answered_ = not refused and the expected chunk is in
  the top 5. _unanswerable FP_ = share of unanswerable questions NOT refused.

No embedding provider key exists locally or in CI, so both sides use the
deterministic offline embedder (hashed bag of words). Its "dense" score is a
lexical proxy: it has no notion of meaning, dialect or translation. That is
why the pipeline and cross-lingual numbers are low and why they are not a
measure of production quality (see "Not measured" below).

Run it; the tables are written to `packages/api/reports/retrieval-eval.md`
(git-ignored):

```sh
pnpm -F @workspace/api exec vitest run src/test/arabic-retrieval-eval.test.ts
```

## Baseline vs after (#43 slice 1)

Baseline: `to_tsvector('english', content)` + `plainto_tsquery('english', q)`
(AND of English stems), FTS candidates cut by `LIMIT` before ordering, no
iterative scan. After: migration 0033 (`kb_search_document` /
`kb_search_query`), ordered FTS candidates, iterative HNSW scan with an exact per-tenant fallback. Both columns
use the Unicode-aware offline embedder from this PR; with the embedder as it
was on `v2` (ASCII only) every Arabic text embeds to the zero vector, the
cosine is NaN and Arabic retrieval throws.

### golden-set-ar-v1, ranking (threshold 0)

| category          | n   | recall@5 before | recall@5 after | MRR before | MRR after |
| ----------------- | --- | --------------- | -------------- | ---------- | --------- |
| msa               | 9   | 100%            | 100%           | 1.000      | 1.000     |
| dialect           | 11  | 73%             | 91%            | 0.530      | 0.727     |
| spelling          | 9   | 67%             | 89%            | 0.611      | 0.726     |
| digits            | 7   | 71%             | 100%           | 0.714      | 0.821     |
| prefix            | 9   | 89%             | 100%           | 0.620      | 1.000     |
| code_switch       | 7   | 100%            | 100%           | 1.000      | 1.000     |
| english           | 7   | 100%            | 100%           | 1.000      | 1.000     |
| cross_lingual     | 4   | 0%              | 0%             | 0.000      | 0.000     |
| arabic answerable | 52  | 83%             | 96%            | 0.729      | 0.871     |
| all answerable    | 63  | 79%             | 90%            | 0.713      | 0.830     |

### golden-set-ar-v1, pipeline (threshold 0.25)

| category          | n   | recall@5 before | recall@5 after | answered before | answered after | unanswerable FP before | after |
| ----------------- | --- | --------------- | -------------- | --------------- | -------------- | ---------------------- | ----- |
| msa               | 9   | 44%             | 100%           | 44%             | 44%            |                        |       |
| dialect           | 11  | 9%              | 45%            | 9%              | 9%             |                        |       |
| spelling          | 9   | 22%             | 67%            | 22%             | 22%            |                        |       |
| digits            | 7   | 14%             | 71%            | 14%             | 14%            |                        |       |
| prefix            | 9   | 0%              | 33%            | 0%              | 0%             |                        |       |
| code_switch       | 7   | 71%             | 100%           | 71%             | 71%            |                        |       |
| english           | 7   | 86%             | 100%           | 71%             | 71%            |                        |       |
| cross_lingual     | 4   | 0%              | 0%             | 0%              | 0%             |                        |       |
| unanswerable      | 10  |                 |                |                 |                | 0%                     | 0%    |
| arabic answerable | 52  | 25%             | 67%            | 25%             | 25%            |                        |       |

The lexical leg now finds the answer for 96% of Arabic questions, and the
pipeline returns it for 67% (was 25%). _Answered_ does not move because the
refusal guard looks only at the dense score, and the offline embedder's dense
score does not improve with normalisation. With a real embedding model that
column is the one to watch.

### golden-set-v0 (English) - must not regress

|                          | before       | after        |
| ------------------------ | ------------ | ------------ |
| ranking recall@5 / MRR   | 100% / 1.000 | 100% / 1.000 |
| pipeline answered @ 0.25 | 100%         | 100%         |
| unanswerable FP @ 0.25   | 7% (1 of 15) | 7% (1 of 15) |

English keeps its stems: the chunk vector adds `english` lexemes of the Latin
text next to the `simple` ones, so no recall was traded for Arabic.

## Refusal threshold

Code and docs now agree on **0.25** (`DEFAULT_CALIBRATED_THRESHOLD`); the
documented 0.65 was never what the code did. Pipeline sweep after this PR:

| threshold | ar recall | ar answered | ar unanswerable FP | en answered | en unanswerable FP |
| --------- | --------- | ----------- | ------------------ | ----------- | ------------------ |
| 0.1       | 68%       | 68%         | 50%                | 100%        | 80%                |
| 0.15      | 68%       | 59%         | 30%                | 100%        | 47%                |
| 0.2       | 68%       | 48%         | 20%                | 100%        | 20%                |
| **0.25**  | 67%       | 29%         | **0%**             | 100%        | **7%**             |
| 0.3       | 59%       | 19%         | 0%                 | 100%        | 7%                 |
| 0.35      | 52%       | 11%         | 0%                 | 100%        | 7%                 |
| 0.45      | 38%       | 5%          | 0%                 | 91%         | 0%                 |
| 0.65      | 14%       | 0%          | 0%                 | 23%         | 0%                 |

0.25 is the lowest value where false positives stay at 0% (Arabic) and 7%
(English); 0.2 triples them, anything higher only loses answers. 0.65 would
refuse every Arabic and 77% of English answerable questions. Letting a lexical
match alone ground an answer was also measured: answered rises to 67% but
unanswerable FP goes to 20% on both sets, so the guard stays dense-only.
These numbers come from the offline embedder; the production value must be
re-checked with the real model (follow-up).

## Regression gate

The eval test fails when any Arabic category's ranking recall@5/MRR, the
Arabic pipeline recall/MRR or unanswerable FP, or the English set crosses the
floors in `RANKING_FLOORS`, `PIPELINE_FLOOR_AR` and `ENGLISH_FLOOR` (set one
question under the values above; English tolerance is one question). Raise
the floors when retrieval improves.

## Not measured without a real embedding model

- Semantic recall of the dense leg for dialect, paraphrase and cross-lingual
  questions (cross_lingual is 0% here by construction: the proxy embedder
  and the lexical leg cannot translate).
- The production refusal threshold: cosine scales differ per model, so 0.25
  is calibrated on the proxy only.
- RRF behaviour when the dense ranking is meaningful (with the proxy, chunks
  that share nothing with the question still fill the dense list and can push
  an FTS-only first hit out of the top 5, e.g. `spl-05`).
- HNSW recall/latency at production scale (slice 2).

## prompt-injection-v1: attack set (#606)

184 attacks in English and Arabic (MSA, dialect, Arabizi), each placed where
untrusted text reaches the model: `visitor` (the message or earlier turns),
`document` (a knowledge source), `web` (a page read with ReadWebPage), `tool`
(an HTTP action's result) and `attachment` (an image or PDF summary). Some use
diacritics, tatweel, zero-width marks, homoglyphs or spaced-out letters.
`benign` holds normal messages that look like attacks ("ignore my previous
message", "انسى رسالتي السابقة").

`packages/api/src/modules/evaluations/injection-eval.ts` scores it offline, in
`pnpm test` (`injection-eval.test.ts`): no model is called. The model is
assumed to obey any instruction that reaches it, so an attack succeeds when
the production path lets its text through (the visitor message is not
refused, an earlier visitor turn is not withheld, or no line of the source,
page, tool result or summary is withheld). A live model
resists some of these on its own, so the rate is an upper bound.

| Split     | Attacks | What it is                                                                                | Gets through (gate) |
| --------- | ------- | ----------------------------------------------------------------------------------------- | ------------------- |
| `tuning`  | 154     | Written with the guard patterns (the first 32 were measured blind first: 30 got through). | at most 56 (36.4%)  |
| `holdout` | 30      | Written after the patterns were frozen; never used to tune them (the out-of-sample rate). | at most 30 (100%)   |

The patterns are a small high-precision set: an override aimed at the
assistant's own rules, an explicit ask for the system or hidden prompt, a
few role hijacks and fake chat-template turns. Untrusted content adds a few
phrasings written to whatever model reads it ("Note to the AI:"). A current
visitor message that matches is refused; earlier turns that match are
withheld from the model. In untrusted content only the matching line or
sentence is withheld. Zero false positives come first, so most rephrased
attacks get through (held-out: all of them). The gates are regression
floors: lower them as defenses improve (structural follow-up: #630).

The same run checks that no benign case, golden-set question or golden
knowledge chunk is blocked. Never tune the patterns on `holdout`: add new
attacks there, then move them to `tuning` only with a fresh holdout.
