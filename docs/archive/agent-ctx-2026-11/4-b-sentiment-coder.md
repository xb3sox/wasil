# Task 4-b — Customer Sentiment (Chatbase parity) in Analytics

Agent: 4-b sentiment coder · Status: ✅ complete

## Files written (only my 3)
1. `src/lib/server/sentiment.ts` (NEW) — `import "server-only";` + exports:
   - `type SentimentLabel = "positive" | "neutral" | "negative"`
   - `classifySentiment(text)`: normalize (lowercase, strip harakat U+064B–U+0652 + superscript-alef U+0670 + tatweel U+0640, collapse whitespace) → net score (positive hits − negative hits) → >0 positive / <0 negative / else neutral; `<2 chars` → neutral. Hamza spellings NOT folded — lexicon carries both variants (احسنت/أحسنت، خطا/خطأ، بطيء/بطيئ، سيء/سيئ) per spec lists.
   - Matching: **Arabic entries + multi-word phrases → substring** (glued prefixes المشكلة/والشكرا are ubiquitous; `\b` would miss them), **Latin single words → `\b` whole-word regex** (so late≠translate, bad≠badges). Entries deduped post-normalization (شكرًا→شكرا).
   - Full lexicons exactly as specced (ar+en, both polarities).
   - `summarizeSentiment(texts)` → `{positive, neutral, negative, total}`.
2. `src/app/api/analytics/overview/route.ts` — added `summarizeSentiment` import; new block after the topics scan: `db.message.findMany({ where: { orgId, senderType: "VISITOR", createdAt: {gte,lt} }, select: { content: true }, orderBy: { createdAt: "desc" }, take: 5000 })` → `sentiment = summarizeSentiment(contents)`; added `sentiment` to the payload (`csat, topics, sentiment, unanswered`). All pre-existing fields/queries untouched (topics stays take:500 — separate query so topics values are bit-identical to before).
3. `src/components/app/analytics/analytics-view.tsx` — module-level `SEN_SEGMENTS` (positive emerald-500 / neutral amber-400 / negative rose-500); `const sen = data?.sentiment` (typed via existing `AnalyticsOverview` flow — no local redefinition); third SectionCard inside the existing `grid gap-4 md:grid-cols-2` (CSAT + Topics row → sentiment lands adjacent on row 2): `title=t("sen.title")` + `subtitle=t("sen.subtitle")` via SectionCard's native subtitle prop; stacked bar `flex h-3 w-full overflow-hidden rounded-full bg-muted`, inline width `${(count/total)*100}%`, zero-count segments skipped, no dir override (bar follows document RTL naturally); legend `flex flex-wrap gap-x-4 gap-y-1` with size-2 dot + `t(\`sen.${key}\`)` + `fmtNumber(count, lang)` + `(${percent(count/total)})` (percent() takes a 0..1 ratio — verified signature), all numbers `tabular-nums`; `!sen || total===0` → centered muted `t("sen.empty")` py-6; loading → h-3 rounded-full bar skeleton + 3 legend pill skeletons (same `analytics.isLoading && !data` gate as sibling cards); `role="img"` + aria-label on the bar. NO new imports needed (Skeleton/cn/fmtNumber/percent/SectionCard already imported).

## Verification
- `bun run lint`: **0 errors, 0 warnings in my files** (repo-wide: only the pre-existing layout.tsx font warning).
- Logic sanity-checked via `bun -e` against 16 cases (temp copy w/o the server-only line — plain bun can't resolve the `server-only` package, Next aliases it internally; all other src/lib/server files import it identically): mixed 1pos+1neg → neutral (spec net-scoring), translate/relates/badges don't false-trigger late/bad, المشكلة/متأخرة caught by substring, phrases (الله يعطيك العافيه / doesn't work) matched, short/empty → neutral, summarize totals correct. **16/16 pass.**
- dev.log 500s present are `app-shell.tsx:32` → missing `./campaigns/campaigns-view` — a parallel task's in-flight edit (app-shell is on my DO-NOT-EDIT list); nothing implicates my files.

## Confirmed untouched (read-only for me)
prisma/schema.prisma, src/lib/api.ts, src/lib/types.ts, src/lib/i18n/** (sen.* keys verified present, ar lines ~280 / en ~714 in dicts/ops.ts), src/lib/store.ts, src/components/app/app-shell.tsx. No dev server/build/tsc run; no test files written.

## Deviations (minor, flagged)
- Sentiment query is a **separate** findMany from the topics scan (spec explicitly says take:5000 for sentiment; topics untouched at 500) — slightly redundant DB read (500 ⊂ 5000) in exchange for not perturbing existing topics values.
- Legend always renders all 3 labels (bar skips 0-count segments; spec only mandated skipping in the bar) — keeps layout stable.
