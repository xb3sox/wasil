# Task 4-a — Chatbase parity: "AI Insights & Suggestions" (weekly summary + suggestions on Overview)

## Status: DONE

## Files written (only my 2)
1. `src/app/api/insights/route.ts` (NEW) — `GET` handler:
   - `requireAuth("VIEWER")` from `@/lib/server/guard`; `lang` param validated to `ar|en` (default `ar`); `refresh=1` bypasses cache.
   - 7-day window **mirrors `/api/analytics/overview` "7d" convention** exactly (Riyadh-midnight of 6 days ago → now via `riyadhDayKey`), so insight numbers agree with the KPI row above. That route's `topTopics`/`STOPWORDS` are local (not exported) → mirrored verbatim with a "keep in sync" comment; same `unanswered` logic (created-in-range `ESCALATED` + `not RESOLVED`; SOURCE rule keys off `unresolved > 0 && topics.length > 0`), same resolution-rate numerator (`RESOLVED` + `lastMessageAt` in range), same escalation source (`analyticsEvent eventType "escalated"`), same CSAT (`Message.rating UP/DOWN` on AI messages in range → `round(up*100/total)`).
   - Rates stored as **percents 0–100 (1 decimal, ×1000÷10)** matching analytics' `resolutionRate` and the UI's `${x}%` rendering → suggestion thresholds written in percent (escalation > 15, automation < 70, csat < 75 = spec's 0.15/0.7/75).
   - LLM: `chatComplete({system, user, maxTokens: 220, temperature: 0.3})` from `@/lib/server/summary`; system prompt localized ar/en with the exact spec instructions (2–3 sentences, only provided numbers, Latin digits, plain text); user = compact JSON `{metrics, messages, topTopics}`. Output sanitized (strip `*_#\``, collapse ws). `""` on LLM failure OR `conversations === 0` (LLM call skipped for empty weeks) → deterministic ar/en summary built from the numbers (empty-week neutral copy when 0).
   - Suggestions: deterministic, max 4, spec priority order SOURCE→ARTICLE→ACTION→TRAINING, AGENT fallback when none triggered but `conversations > 0`; all title/impact strings ar+en server-side (exact spec copy).
   - Cache: module-scope `Map` keyed `` `${orgId}:${lang}` ``, TTL 15 min, served entries return `{...hit.data, cached: true}`; small sweep on write keeps the map bounded. `jsonOk` / `try→handleApiError` per house style. Read-only → no audit (per spec).

2. `src/components/app/overview/overview-view.tsx` (MODIFIED) — added `InsightsCard` (same file, per spec):
   - `useQuery({ queryKey: ["insights", lang], queryFn: () => api.insights.get(lang) })`; rendered right after the KPI row (inside the non-empty-account branch, so it never fights the empty-account hero).
   - SectionCard header: title/subtitle `insights.*` + actions = period `<Badge variant="secondary">` + refresh `Button variant="ghost" size="icon" className="size-9"` with `RotateCw` (`animate-spin` while `isRefetching`, disabled during refresh, `sr-only` "refreshing" status). Refresh = `qc.invalidateQueries({queryKey:["insights"]})` (spec's sanctioned path — see deviations for the `?refresh=1` caveat).
   - Body: summary `<p dir="auto" text-sm leading-relaxed>`; metrics strip `grid grid-cols-2 sm:grid-cols-4 gap-3` of `rounded-lg border p-3` cells (label `text-xs text-muted-foreground`, value `text-lg font-semibold tabular-nums`, `fmtNumber` + `%`, null → "—"); CSAT cell appended 5th only when `csat != null`.
   - Suggestions: `insights.suggestionsTitle` heading + `space-y-2` rows (`flex items-start gap-3 rounded-lg border p-3`), icon in `size-9 rounded-md bg-primary/10 text-primary` (ACTION→Zap, SOURCE→BookOpen, ARTICLE→FileText, AGENT→Bot, TRAINING→RefreshCw via `SUGGESTION_ICON: Record<InsightSuggestionDTO["kind"], LucideIcon>`), outline kind chip + title (text-sm font-medium), impact (text-xs muted), all `text-start`.
   - Footer: `insights.aiNote` · `insights.generatedAt {time}` with inline `Sparkles size-3`, `text-[11px]`.
   - States: loading → skeleton (paragraph + 4 metric cells + suggestion row); error → `ErrRetry onRetry={refetch}`; `conversations === 0` → centered `insights.emptySummary` (`text-sm text-muted-foreground py-6`); zero suggestions just omit the block.
   - RTL-safe: only logical utilities (text-start, gap, ps-free — no pl/pr/ml/mr/left/right). New imports: `Badge`, `type LucideIcon`, `FileText/RefreshCw/RotateCw/Zap`, `type InsightSuggestionDTO`.

## Conventions kept
- Route header comment style like `leads/analytics` routes; `NextRequest`, `jsonOk`, `handleApiError`, `HttpError`-free (no manual throws needed); zod not needed (only two enum-ish query params, validated inline like analytics does for `range`).
- All UI strings via `t()` from existing `insights.*` keys only (no dict edits). Numbers via `fmtNumber(n, lang)` (Latin digits in ar). Date format uses `ar-SA-u-ca-gregory-nu-latn` per the file's `todayLong` convention.
- Query key `["insights", lang]` — lang-scoped so switching UI language refetches the matching server-language summary.

## Deviations from spec (small, intentional)
1. **Rate units**: DTO rates are percents 0–100 (not 0–1 fractions) so `automationRate: 68.3` renders as `68.3%` per the spec's own frontend rule `${x}%`; thresholds adjusted accordingly (spec wrote `0.15`/`0.7` as fractions — same intent, one consistent unit). `csat` stays 0–100 (analytics `scorePct` convention).
2. **`?refresh=1` from the UI**: `src/lib/api.ts` is frozen and its `api.insights.get(lang)` can't append `refresh=1`, so the button uses the spec's own "simplest" alternative (`invalidateQueries` → refetch). The server route fully supports `?refresh=1` for any caller that can send it; without it, a refetch within the 15-min TTL returns the cached payload (`cached: true`).
3. **generatedAt locale**: `ar-SA-u-ca-gregory-nu-latn` instead of bare `ar-SA` — bare `ar-SA` emits Hijri calendar + Arabic-Indic digits, against the product-wide Latin-digits/Gregorian convention used everywhere else in this file.
4. **messages count**: spec asks to compute it but the DTO has no field; it's fed to the LLM prompt (`{metrics, messages, topTopics}`) so it isn't a dead query.
5. **Riyadh-aligned window** (`now-7d` spec wording vs analytics route's day-aligned convention): chose the analytics convention as the spec also mandates "copy the exact convention used by the analytics route" — keeps the insights metrics consistent with the visible KPI row.

## Lint / runtime
- `bunx eslint` clean (exit 0) for both my files. Repo-wide `bun run lint` has **pre-existing/concurrent failures NOT from this task**: `agent-detail.tsx:499 'KnowledgeTrainingBar' is not defined` (error, another owner) and `layout.tsx` no-page-custom-font warning.
- dev.log shows the same unrelated in-flight breakage (`app-shell` can't resolve `./campaigns/campaigns-view` → page 500s) from the campaigns task owner; zero log entries mentioning `insights`/`overview-view` — my route/view compile clean.

## Shared files: untouched
`prisma/schema.prisma`, `src/lib/api.ts`, `src/lib/types.ts`, `src/lib/store.ts`, `src/lib/i18n/**`, `src/components/app/app-shell.tsx`, `src/lib/server/audit.ts`, `package.json` — none edited.
