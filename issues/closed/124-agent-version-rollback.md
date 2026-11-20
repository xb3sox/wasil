---
name: "Agent version rollback + diff UI — version history, config diff, idempotent restore"
id: "ISSUE-124"
labels: ["epic:upgrade-mission", "agent-ready", "production-grade", "priority:high"]
depends_on: ["ISSUE-120"]
assignees: ["agent"]
milestone: "v1.0-readiness"
github: ""
---

# ISSUE-124 — Agent version rollback + diff UI

> **Status: CLOSED (verified).** Roadmap row 4 of the upgrade mission
> (ISSUE-120 §4, stage 4: agent testing/versioning). The audit found the
> AgentVersion snapshot data already existed (minted on every publish) but had
> NO surface: no history view, no diff, no restore. This issue ships the full
> vertical — history index API, snapshot read API, idempotent rollback with
> P2002 arbitration, pure config-diff engine, and the RTL-first version
> history dialog in the agent workspace.

## Scope & design decisions

1. **Forward-only history (rollback mints a new version).** Restoring version
   N applies N's config but creates snapshot N+1 — history is append-only, so
   "undo the undo" is just another rollback and audit never lies about what
   was served when. The confirm-dialog copy states this explicitly.
2. **Config-only restore.** Status is operational state, not configuration: a
   PAUSED agent stays PAUSED; the minted snapshot embeds the agent's CURRENT
   status so the publish route's GATE-1 fingerprint check stays coherent
   (post-rollback re-publish is correctly idempotent — pinned by test).
3. **One diff law, two consumers.** `src/lib/agent-diff.ts` is a pure,
   client-safe module used by BOTH the UI (render what restoring changes) and
   the rollback route (empty diff = no-op guard, the publish GATE-1 symmetry).
   Identity/status/version/timestamps are never diffs; null/""/undefined all
   compare as unset; JSON key order never registers as a change.
4. **Concurrency = publish protocol.** Same read → transaction(update +
   insert N+1) → P2002-retry loop as the publish route (unique (agentId,
   version) arbitrates racing writers).
5. **Snapshot trust is verified, not assumed.** Stored JSON is parsed
   defensively (corrupt → 500, never a half-parsed leak) and re-validated with
   `validateForPublish` before it can flow back into a live agent.
6. **UI placement.** An outline "الإصدارات" button in the agent-detail header
   (all statuses — a paused agent still has history worth inspecting) opens a
   `sm:max-w-2xl` dialog: version listbox (desc, v-badge + Gregorian
   timestamp + "الحالي" chip on latest) → diff panel vs live config
   (field-labeled rows, enum values localized via existing keys, blobs as
   `dir="ltr"` monospace JSON, current → snapshot arrow with `flip-rtl`) →
   gated restore button → AlertDialog confirm → toast + list refresh to the
   minted version. "تعديلات غير منشورة" chip surfaces draft drift on the
   latest snapshot. Field labels REUSE existing i18n keys (setName, insTone,
   insInstructions…) — only 3 new field labels (model/widget/dataCapture).

## Changes

**Create:** `src/lib/agent-diff.ts` ·
`src/app/api/agents/[id]/versions/route.ts` (GET — index, summary rows only) ·
`src/app/api/agents/[id]/versions/[version]/route.ts` (GET — parsed snapshot
DTO; malformed → 400, missing → 404, corrupt → 500) ·
`src/app/api/agents/[id]/rollback/route.ts` (POST — zod `{version}`, the laws
above) · `src/components/app/agents/version-history.tsx` ·
`tests/unit/agent-diff.test.ts` (8) · `tests/integration/agent-rollback.test.ts` (9).

**Modify:** `audit.ts` (AGENT_ROLLBACK = "agent.rollback") · `types.ts`
(AgentVersionSummaryDTO) · `api.ts` (agents.versions/version/rollback) ·
`agent-detail.tsx` (header mount) · dicts `agents.ts` (15 vh* keys ×AR/EN) +
`ops.ts` (st.audit.agent.rollback ×AR/EN).

**Do NOT modify:** publish route semantics (GATE-1 untouched — only its local
fingerprint stays local; rollback reuses the diff module instead), Prisma
schema (zero migrations — AgentVersion already existed), widget/public APIs.

## Verification

- `bun run test` → exit 0: **465 passed / 2 todo** (448 + 17 new).
  Integration pins: restore-happy-path (config == v2 values, version → 4,
  snapshots [2,3,4], v4 snapshot == restored config + current status, audit
  row `{fromVersion:3, restoredTo:2, newVersion:4}`); idempotent no-op
  (config-matching restore mints nothing); PAUSED-stays-PAUSED + snapshot
  embeds PAUSED; post-rollback re-publish idempotent (GATE-1 coherent);
  unknown version 404 / cross-org 404 / SUPPORT_AGENT 403 / malformed body
  400 / malformed param 400; history index desc + ISO + empty-for-draft;
  snapshot read returns the parsed DTO.
  Unit pins: identical → []; identity/status/version/timestamps never diff;
  null/""/undefined equal; blob key-order immune; nested blob change; empty
  blob = unset; missing keys degrade to unset; display-order stability.
- `bunx tsc --noEmit` → 0 errors · `bun run lint` → 0 errors (20 known
  warnings — the one new exhaustive-deps warning was fixed via useMemo).
- `bun run i18n:check` → **1733 = 1733** (1717 + 16).
- Browser QA (agent-browser, demo workspace عبدالله/OWNER):
  - AR 1440: empty state on never-published agent → publish v2 → edit
    instructions → publish v3 → history shows v3 (الحالي) + v2; v3 diff
    "لا توجد فروقات"; v2 diff shows التعليمات العامة old/new values;
    استعادة → confirm → toast "تمت الاستعادة إلى الإصدار 2" → list
    refreshes to v4 (الحالي) + v3 + v2; v4 diff clean.
  - DB cross-check: version 4, ACTIVE, instructions restored (test marker
    gone), snapshots [2,3,4], audit row present.
  - EN 1440: "Versions" button, "Version history" dialog, "GENERAL
    INSTRUCTIONS" diff with correct from/to direction, "Restore version 3".
  - Mobile 375 AR: scrollWidth **375** (zero overflow), dir=rtl, dialog +
    list + diff fully reachable.
  - Dark mode: diff rows/cards adapt (evidence screenshots).
  - Zero page errors, zero console errors on every step.
  - Evidence: `audit/issue-124-{history-diff-ar-1440, history-after-rollback-ar-1440,
  history-en-1440, history-diff-en-1440, history-ar-mobile375,
  history-diff-ar-mobile375, history-diff-ar-dark-1440, history-diff-ar-dark-wide}.png`.

## Deferred (recorded, with reasons)

- Two-arbitrary-version diff (A vs B, not just vs-live) — the UI always has
  the live agent loaded and "what will change" is the decision users make;
  A-vs-B compare can ride ISSUE-125+ eval tooling if asked for.
- Version restore for knowledge sources — knowledge has its own reprocess
  pipeline; snapshots there are a different design problem (ISSUE-129 scope).
- Webhook/notification on rollback — org-wide Notification model would spam
  (same reason as ISSUE-122's deferred assignment notification).
