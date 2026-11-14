# Server-side Arabic messages — inventory (ISSUE-022)

**Decision context:** Wasil AI is Arabic-first (D11). Server messages (API errors, notifications,
agent summaries) reach end users inside an Arabic-primary UI. A full server i18n framework is
**N/A by product intent** — the `t()` fallback (missing EN key → Arabic, D11) plus this inventory
keep parity knowable end-to-end. Client dict parity is enforced by `bun run i18n:check`
(`scripts/i18n-check.ts`, CI step in the `verify` job).

## Classification rule

- **intentional** — server-generated Arabic string, displayed in the Arabic-first UI; no dict needed.
- **bilingual pair** — server-side `[ar, en]` tuple selected by context (no dict pipeline).
- **never touch** — functional contract strings; changing them breaks behavior (not i18n).

## Canonical sites (verified 2026-11-07)

| Site | String | Status | Rationale |
|---|---|---|---|
| `src/lib/server/http.ts:198` | `حدث خطأ داخلي — حاول مجددًا` (500 body) | intentional | Generic fallback shown in Arabic-first UI; client wraps with `errorMessage()` |
| `src/lib/server/guard.ts:75` | `هذه المساحة معلّقة من إدارة المنصة…` (403) | intentional | Org-suspension gate; Arabic-first audience (suspended-org admins) |
| `src/lib/server/chat-engine.ts:64-72` | `ESCALATION_LABELS` | bilingual pair | `Record<reason, [ar, en]>` — inbox picks by UI language |
| `src/lib/server/chat-engine.ts:630,653,676` | lead / appointment / escalation notification titles | intentional | In-app notification center is Arabic-first (same strings as its dict copy) |
| `src/app/api/webhooks/*`, `src/lib/server/webhooks` | — | n/a | No user-facing text (machine contract) |

## Sweep result (same date)

Arabic literals exist in ~25 server files (`src/lib/server/*.ts` + `src/app/api/**/route.ts`).
Per-file counts from the sweep: `summary.ts` 30 · `rag.ts` 45 (AR processing labels used by the
Arabic extractor — internal) · `email.ts` 4 · `usage.ts` 6 · `integrations.ts` 6 · `ingest.ts` 6 ·
auth routes 2–6 each · misc singletons. All classified **intentional** under the rule above:
every one renders inside the Arabic-first dashboard UI, and client surfaces that show server
messages route them through `errorMessage()` unchanged. Extraction would add a server i18n
framework for zero user-visible gain — deliberately out of scope (issue Constraint).

## Do-not-touch contracts (functional, not i18n)

- `chat-engine.ts:107` — `[[ESCALATE(:REASON)]]` directive regex.
- `[[LEAD]]` / `[[APPT]]` token handling — handoff contract strings (repo invariant).

These are never reworded, moved, or routed through dicts.
