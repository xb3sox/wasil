# Task 4-c — Chatbase parity: "Retrain + Auto-retrain" for agent knowledge

Agent: Wasil AI · Project: /home/z/my-project (Next.js 16 App Router, Arabic-first RTL SaaS)

## Files created / modified

| File | Change |
|---|---|
| `src/app/api/agents/[id]/retrain/route.ts` | **NEW** — POST manual retrain |
| `src/lib/server/knowledge.ts` | **EDIT (2-line guarded `if`)** — auto-retrain gate in `createKnowledgeSource` |
| `src/components/app/agents/agent-detail.tsx` | **EDIT** — `KnowledgeTrainingBar` + knowledge tab wiring |

## Backend 1 — POST `/api/agents/[id]/retrain`

- `requireAuth("AGENT_MANAGER")` + org-scoped agent via `getOrgAgent(ctx.orgId, id)` + `HttpError(API_ERROR_CODES.NOT_FOUND, "الوكيل غير موجود", 404)` — identical to `GET /api/agents/[id]`.
- Sources: `db.knowledgeSource.findMany({ where: { agentId: id, orgId: ctx.orgId, status: { in: ["PENDING", "FAILED"] } } })`.
- **Ingest function reused: `ingestSource(sourceId, text)` from `@/lib/server/ingest`** (same one `/api/knowledge/[id]/reprocess` calls). Text recovery mirrors reprocess exactly: URL sources → `fetchPublicPage(location)` (SSRF-guarded); others → overlap-stripped chunk rebuild (100/80/60/40 fallbacks). No internal fetches.
- Sequential loop, per-source `try/catch` — a failing source never aborts the run (`ingestSource` persists FAILED + readable Arabic error itself).
- Unrecoverable sources (PENDING TEXT/FAQ with no chunks — raw text is not persisted by the existing storage model) are flipped to FAILED with reprocess's own guidance message so they don't burn future retrains silently.
- `audit({ orgId, actorRef: ctx.userId, action: "agent.retrain", resourceRef: id, metadata: { processed } }).catch(() => {})`.
- Returns `jsonOk({ ok: true, processed })` — matches `api.agents.retrain` typing.

## Backend 2 — Auto-retrain gate (⚠ documented deviation)

**The task assumed each of `/api/knowledge/upload|text|url|faq` kicks off processing inline. Reality: none of them do.** All creation routes delegate to the shared pipeline `createKnowledgeSource` in `src/lib/server/knowledge.ts` (quota → org-scope agent → persist PENDING → ingest), and **`/api/knowledge/upload` does not exist** in the codebase (file-type sources have no API route; `extractFromFile` has zero callers). Gating per-route is impossible without touching the shared helper anyway (the ingest call lives inside it), so the **single guarded `if` was placed in `createKnowledgeSource`** — one edit, covers text/url/faq uniformly:

- `autoRetrain` is read off the agent row already loaded by `getOrgAgent` (no extra query); defaults `true` (org-scope / no-agent → unchanged behavior).
- `if (autoRetrain) { try { await ingestSource(...) } catch {} }` — when OFF the row stays `PENDING`, `lastProcessedAt` stays null, response DTO unchanged (status may read PENDING).

No schema/lib/type/i18n/audit/serialize/agents-route files touched (constraint list respected; `knowledge.ts` is not on the DO-NOT-EDIT list).

## Frontend — `agent-detail.tsx` only

- **`KnowledgeTrainingBar`** (new in-file component) rendered above `<SourceManager>` inside `<TabsContent value="knowledge">` (tab got `space-y-3`); row layout `flex flex-wrap items-center gap-2` (RTL-safe, gap-only, logical properties).
- **Last trained**: reads the SAME React Query cache entry SourceManager fills — `queryKey ["knowledge", agentId]` + `api.knowledge.list({ agentId })` (copied exactly from source-manager.tsx) → no extra request. Max `lastProcessedAt` formatted via `Intl.DateTimeFormat(lang === "ar" ? "ar-SA" : "en-GB", { dateStyle: "medium", timeStyle: "short" })`; none → `agents.lastTrainedNever`. `text-xs text-muted-foreground` + `Clock3 size-3.5`.
- **Retrain**: `GatedButton` (file's permission pattern, mirrors publish/pause) `variant="outline"`, `className="h-9"`, `title`/`aria-label = agents.retrainDesc`; `RefreshCw size-4` with `animate-spin` while pending; label swaps to `agents.retraining`. onSuccess: toast `agents.retrainedToast` + `agents.retrainedToastDesc` `{count: res.processed}`, invalidates `["knowledge", agentId]`, `["knowledge"]`, `["agent", agentId]`.
- **Auto-retrain**: `Switch` (already imported in the file) + `Label` + small muted `agents.autoRetrainDesc`; `checked = agent.autoRetrain` from the detail query; onCheckedChange → `api.agents.setAutoRetrain(agentId, v)` → invalidates `["agent", agentId]` + `["agents"]`; `disabled={!canManage || pending}` with `opacity-70` guard when lacking permission (mirrors the file's `disabled:opacity` convention).
- `GatedButton` extended with backward-compatible optional `title` / `className` passthrough (no existing call sites affected).
- Lucide imports added: `Clock3`, `RefreshCw`.

## Additions beyond the letter of the spec (deliberate, reported)

1. Rate limit on retrain: shares the `kadd:${userId}` 20/min bucket with the add/reprocess routes (each URL source does an outbound fetch + full re-ingest — same expensive-work budget rationale as `/knowledge/[id]/reprocess`).
2. `orgId: ctx.orgId` added to the retrain source query (belt-and-braces on top of the agent FK; mirrors reprocess's tenant check — same result set by FK integrity).
3. Unrecoverable PENDING TEXT/FAQ sources are marked FAILED with the reprocess guidance message during retrain (otherwise they'd loop PENDING forever with no feedback).

## Verification

- `bun run lint`: **0 errors** (1 pre-existing unrelated warning in `src/app/layout.tsx`).
- `dev.log`: no compile/runtime errors reference any touched file. Pre-existing baseline error `Module not found: ./campaigns/campaigns-view` in `app-shell.tsx` (line 117 of dev.log, ~210 occurrences) predates this task and belongs to another workstream — app-shell.tsx is on the DO-NOT-EDIT list, left untouched.
- Dev server / build / tsc not run per constraints; types hand-verified against `api.ts` (`retrain`, `setAutoRetrain`, `knowledge.list`), `types.ts` (`AgentDTO.autoRetrain`, `KnowledgeSourceDTO.lastProcessedAt`), i18n dict keys, `http.ts` (`jsonOk` passthrough), `guard.ts` (`AuthContext.userId`), `audit.ts` (`action: string` accepts `"agent.retrain"`).

## Known limitation (storage model, not this task)

TEXT/FAQ sources added while auto-retrain is OFF cannot be recovered by retrain — the pipeline never persists raw text and a PENDING source has no chunks. Retrain surfaces reprocess's own guidance ("أضف المصدر من جديد"). Full recovery would need a `rawText` column on `KnowledgeSource` (schema change, out of scope). URL sources re-fetch cleanly; previously-READY sources rebuild from chunks.
