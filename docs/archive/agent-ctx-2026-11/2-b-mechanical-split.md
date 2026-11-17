# Task 2-b — mechanical file-split refactor (ISSUE-087 protocol) — work record

Agent: Task 2-b (backend/fullstack) · date: 2026-11-14

## What was done

Verbatim line-range extractions only (no logic changes, no security-invariant
"cleanup", Arabic strings/security comments byte-identical). Every new server
module starts with `import "server-only";` on line 1. No barrel files; facade
re-exports at the bottom of both original server files keep all import sites
compiling with zero import-site churn. Gates (test/lint/typecheck) NOT run —
left to the orchestrator per protocol.

### 1. src/lib/server/ingest.ts (628 → 153 lines) + 4 new files
- `src/lib/server/fetch-guard.ts` (173): BLOCKED_HOST_PATTERNS, isPrivateIp
  (IPv4-mapped-IPv6 recursion verbatim — security invariant), assertSafeWebhookUrl,
  assertPublicHop (now exported for page-fetch), guardedPublicFetch (SEC-1
  cross-origin header-stripping on redirect hops verbatim).
- `src/lib/server/html-text.ts` (22): htmlToText.
- `src/lib/server/page-fetch.ts` (93): PublicPageHtml (private), fetchPublicPageHtml
  (private), fetchPublicPage (public); imports assertPublicHop + htmlToText.
- `src/lib/server/crawler.ts` (198): CrawlResult, crawl consts/regexes,
  extractSameOriginLinks, normalizeCrawlUrl, crawlSite.
- `ingest.ts` remains: IngestResult, detectLang (NOT merged with ai.ts
  detectLanguage — different thresholds, behavior-defining), ingestSource,
  reindexSourceEmbeddings, reindexOrgStale + facade re-exports
  (assertSafeWebhookUrl, guardedPublicFetch, fetchPublicPage, crawlSite).
- DELETED dead `termsPreview` export (old lines 626-628) — verified zero
  importers repo-wide; its `tokenize` import was removed from the rag import
  accordingly. `HttpError`/`API_ERROR_CODES`/`lookup`/`isIP` imports moved with
  their consumers.
- `tests/integration/ssrf.test.ts` pin comments updated (header pins →
  fetch-guard.ts:7-18 / :20-51 / :53-89; describe titles → fetch-guard.ts).
  Behavior assertions unchanged.

### 2. src/lib/server/chat-engine.ts (808 → 468 lines) + 5 new files
- `src/lib/server/sse.ts` (43): sseStream (imports StreamEvent, logError).
- `src/lib/server/directives.ts` (75): DIRECTIVE_TOKEN_RE + createDirectiveScrubber,
  both exported.
- `src/lib/server/custom-actions.ts` (149): CustomAction (kept local —
  consolidation with @/lib/types explicitly deferred), ACTION_LIMITS,
  parseCustomActions, shortActionReason, executeCustomAction, runCustomActions;
  imports fetch-guard helpers (NOT from ./ingest).
- `src/lib/server/chat-locks.ts` (36): turnLocks Map (single owner) + acquireTurnLock.
- `src/lib/server/whatsapp-thread.ts` (56): threadLocks Map (single owner) +
  resolveWhatsAppConversation.
- `chat-engine.ts` remains: ChatEngineParams, LEAD_FIELDS, ESCALATION_LABELS,
  validAppointmentSlot, runChatTurn (directive side-effects inline — conversation
  is a mutable shared local). Facade at bottom re-exports sseStream,
  resolveWhatsAppConversation, runCustomActions + type CustomAction. Internals
  imported directly: createDirectiveScrubber, acquireTurnLock, runCustomActions.
- `AGENTS.md` line ~49 pin updated: chat-engine.ts:107 → src/lib/server/directives.ts:3.
- `tests/integration/chat-engine-lifecycle.test.ts` pins updated (sseStream →
  src/lib/server/sse.ts; usage reservation → chat-engine.ts:99-130; directive
  scrubbing → src/lib/server/directives.ts:3-75). Assertions unchanged.

### 3. src/components/app/agents/source-manager.tsx (670 → 347) + 3 new files
- `source-add-dialog.tsx` (184): exported AddKind + AddSourceDialog (verbatim).
- `source-preview-sheet.tsx` (73): preview Sheet with previewQ useQuery moved
  inside (props previewId/onClose); query key ["knowledge-detail", previewId],
  enabled, staleTime: 0 verbatim; Sheet side={lang === "ar" ? "left" : "right"}
  RTL contract preserved.
- `source-table.tsx` (138): table + sourceTypeIcon; props filtered/agents/
  canManage/onPreview/onReprocess/onDelete; agentName computed from agents prop.
- `source-manager.tsx` remains: state, sourcesQ (3s poll while PENDING/PROCESSING
  verbatim) + agentsQ, 5 mutations with FN-4 onSuccess bodies + ISSUE-065
  pluralAr crawl toast verbatim, invalidate, stats chips, toolbar, composition.
  Cache-key contract qKey = agentId ?? agentFilter drives ["knowledge", qKey] —
  unchanged. Named export SourceManager unchanged.

### 4. src/components/app/agents/agent-wizard.tsx (763 → 358) + 8 new files
- `wizard-shared.ts` (16): PendingSource, pseq/pnext, STEPS.
- `wizard-step-indicator.tsx` (41), `wizard-business-step.tsx` (107, wz-* ids +
  aria-describedby="wz-step-error" verbatim), `wizard-purpose-step.tsx` (59),
  `wizard-knowledge-step.tsx` (170, KnowledgeStep verbatim), `wizard-persona-step.tsx`
  (118), `wizard-preview-step.tsx` (54, Playground import moved here),
  `wizard-publish-step.tsx` (47).
- `agent-wizard.tsx` remains: "use client" orchestrator — all ~15 useState +
  nameTouched ref, reset effect, personaBody, createSources (invalidates
  ["knowledge", agent.id] AND ["knowledge", "all"] verbatim), ensureCreated,
  next/back (step-0 auto-add stays), finish/publish, addPending, applyTemplate,
  dialog shell, error banner, footer. Named export AgentWizard unchanged.
- All step components presentational; state threads via props; no new
  user-facing strings (i18n parity safe).

## Facade compile-safety (verified by import-site audit)
- ingest.ts importers unchanged & covered: integrations.ts (guardedPublicFetch),
  webhooks/route.ts + webhooks/[id]/route.ts (assertSafeWebhookUrl),
  knowledge/url (crawlSite, fetchPublicPage), knowledge/[id]/reprocess
  (ingestSource, fetchPublicPage), knowledge/reindex (reindexOrgStale),
  knowledge.ts (ingestSource), ssrf.test.ts (assertSafeWebhookUrl,
  guardedPublicFetch — stubs global fetch, no vi.mock).
- chat-engine.ts importers covered: v1/messages, playground, widget message,
  whatsapp webhook + simulate routes; vi.mock("@/lib/server/chat-engine") suites
  (widget-message, whatsapp-replay, whatsapp-routing) replace the whole module —
  unaffected; lifecycle suite runs the real engine through the facade.

## Deviations (with reasons)
1. `custom-actions.ts` does NOT import logError (plan listed it): the moved
   section never calls it — the only logError use is the runChatTurn catch,
   which stays in chat-engine.ts. Importing it would fail the lint gate
   (unused import).
2. ingest.ts rag import pruned to drop `tokenize` — dead code consequence of
   the mandated termsPreview deletion (only consumer).
3. ssrf.test.ts describe title at line ~27 ("guardedPublicFetch (ingest.ts)")
   also updated → "(fetch-guard.ts)" — same stale-file-reference class as the
   two spots the plan listed; test names are not behavior assertions.
4. Lifecycle pin "chat-engine.ts:364-395" was ALREADY stale pre-split (actual
   reservation block was 406-437); repinned to the real post-split location
   chat-engine.ts:99-130.
5. Source-table agentName: `agentsQ.data?.find(...)` → `agents.find(...)` —
   mechanical prop-threading adaptation (agents passed as a plain prop).
6. wizard-preview-step retry button: inline `() => { void ensureCreated(); }`
   became the `onRetry` prop wired as `onClick={onRetry}`; orchestrator still
   passes `() => { void ensureCreated(); }`. Identical behavior.
7. Plan's "3 queries" in remaining source-manager: previewQ moved into the
   preview sheet per the explicit preview-sheet bullet, so 2 queries remain
   (sourcesQ + agentsQ). Followed the more specific bullet.

## Noticed but not fixed (pre-existing)
- knowledge-view.tsx:24 comment still cites the `["knowledge","org"]` key that
  agent-wizard's comment says nothing reads — doc-only inconsistency outside scope.
- instrumentation.ts Edge-Runtime `process.on` warnings in dev.log — pre-existing.
- CustomAction duplicated shape vs @/lib/types — explicitly deferred follow-up.
