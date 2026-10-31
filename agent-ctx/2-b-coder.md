# Task 2-b — Agents Module (frontend) — Work Record

**Task ID:** 2-b · **Scope:** Agents frontend (list, detail, wizard, playground, knowledge sources) + agents dictionary.

## Files written (all owned by this task)

| File | Lines | Purpose |
|---|---|---|
| `src/lib/i18n/dicts/agents.ts` | 534 | Full ar/en dictionaries under root namespace `agents` — **249 keys per language, perfect ar/en parity** |
| `src/components/app/agents/agents-view.tsx` | 315 | Agents grid, status filter chips (ALL/DRAFT/ACTIVE/PAUSED/ARCHIVED), card dropdown (open/pause/resume/duplicate/archive/delete), AlertDialog delete, wizard trigger, skeletons, EmptyState |
| `src/components/app/agents/agent-wizard.tsx` | 677 | 6-step dialog wizard (business → purpose → knowledge → persona → preview → publish). Creates DRAFT agent on entering preview step, then creates pending sources sequentially (text/url/faq) with toast progress. Retry on create failure. Publish on last step; invalid-config 400s surfaced via `errorMessage`. Skip button. Persona edits after re-entry PATCH the draft. |
| `src/components/app/agents/playground.tsx` | 210 | Streaming chat panel (SSE via `streamChat`): meta→conversationId+citations, delta→provisional bubble with cursor, done→AI bubble, error→SYSTEM bubble + toast. Suggestion chips, reset, auto-scroll, Enter-to-send, compact/full heights. Reused in wizard step 5. |
| `src/components/app/agents/source-manager.tsx` | 620 | Shared knowledge table: agent filter (shadcn Select), search, 4 add dialogs (file w/ drag-drop zone + 10MB guard, url, text, faq), stats chips, 3s polling while PENDING/PROCESSING, preview Sheet with chunks (staleTime 0), reprocess, delete confirm, FAILED error under title + tooltip. Role-gated. |
| `src/components/app/agents/agent-detail.tsx` | 848 | Header card (back, purpose icon, StatusBadge, publicId mono chip, role-gated status actions + dropdown + delete) + 7 lazy tabs: overview (4 StatCards, coverage Progress, config summary), playground, knowledge (SourceManager), instructions form, actions switches + services chips, channels (6 preset widget colors → hex for runtime, position radio, welcome/displayName, embed snippet + copy), settings (+ danger zone AlertDialog). |
| `src/components/app/knowledge/knowledge-view.tsx` | 56 | Org-wide wrapper: PageHeader + 4 StatCards + `<SourceManager showAgentFilter />` (shares `["knowledge","org"]` query key — deduped by TanStack). |

## Contract compliance

- Query keys used exactly as specified: `["agents"]`, `["agent", id]`, `["knowledge", agentId|"org"]`, `["knowledge-detail", id]`, `["agent-stats", id]`. All mutations invalidate + toast; every async button has `Loader2`-style spinner (border spin span) + disabled.
- All controls gated by `can(activeRole, "AGENT_MANAGER")`; disabled controls wrapped in `<span tabIndex={0}>` inside `TooltipTrigger` so the "صلاحيات غير كافية" tooltip actually fires on disabled buttons.
- RTL-safe throughout: `ps-/pe-/ms-/me-/text-start`, `flip-rtl` on directional icons (back arrow, send). No hardcoded UI copy — everything through `t("agents.*")` / `t("common.*")` / `t("status.*")`.
- No `any`, no unused vars, only lucide icons. `bunx eslint` on my files: **0 errors, 0 warnings**. `tsc --noEmit` on my files: **clean**.

## Verification done

- Dict coverage script: 230 distinct `t()` keys used by the 6 components — all resolvable in ar/en (0 missing); dynamic keys (`filter{STATUS}`, `purpose{P}`, `purpose{P}Desc`, `ind{I}`, `tone{T}`, `rl{L}`, `type{K}`) verified present in both languages.
- `bun run dev` compiles (dev.log shows `✓ Compiled` + `GET / 200`). Runtime E2E of my views not possible yet because backend routes (`/api/auth/me`, `/api/agents`, …) 404 — Task 2-a backend not merged at time of writing.

## Contract gaps / notes for other tasks

1. **`src/lib/i18n/index.tsx`** (core-owned, do-not-modify): `bun run lint` fails at project level with `react-hooks/set-state-in-effect` (line 56, `setLangState` inside useEffect). Pre-existing, not caused by 2-b. Core team should fix (e.g. lazy-init state from localStorage).
2. **`src/components/shared/ui-bits.tsx` + `badge.tsx`** (core-owned): `StatusBadge` maps ACTIVE/READY→`"success"`, PAUSED/PENDING→`"warning"`, but `Badge`'s cva only defines default/secondary/destructive/outline. Those badges currently render unstyled (no color). Core should add `success`/`warning` variants to `badgeVariants` (ts error already visible in `tsc --noEmit`).
3. **`app-shell.tsx`** (core-owned): uses `usage.data.usedMessages/limitMessages` but `UsageSummary` has `messages`/`limitMessages` — ts error at lines 121–126. Not 2-b scope.
4. `streamChat` event field names were not defined in the contract; playground tolerantly reads `text|delta`, `conversationId|conversation_id`, `sources|citations`. If the backend 2-a settles on other names, only `playground.tsx` needs a one-line tweak.
5. Wizard business description is stored as `description` **and** prefixed into `instructions` using dict key `agents.instrPrefix` ("معلومات النشاط:") per spec.
