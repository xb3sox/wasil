---
name: "Inbox collaboration v1 — labels, priorities, assign-to-member"
id: "ISSUE-122"
labels: ["epic:upgrade-mission", "agent-ready", "priority:high"]
depends_on: ["ISSUE-120"]
assignees: ["agent"]
milestone: "v1.0-readiness"
github: ""
---

# ISSUE-122 — Inbox collaboration v1

> **Status: CLOSED (verified).** Roadmap row 2 of the upgrade mission
> (ISSUE-120 §4). The shared inbox previously supported only self-assignment,
> no priority signal, and no label taxonomy — the three primitives every
> multi-agent helpdesk needs to triage. All three landed with full backend
> contracts, regression coverage and browser QA.

## Scope

1. **Labels** — org-scoped taxonomy (`Label` model: name + token color, unique
   per org, cap 50/org, cap 10 per conversation). Create + apply/remove =
   SUPPORT_AGENT; rename/recolor/delete = AGENT_MANAGER (shared taxonomy is a
   management concern). Replace-set semantics (`labelIds[]`) for idempotent UI
   toggles. Cascade: label delete removes joins; org delete removes labels.
2. **Priorities** — `Conversation.priority` URGENT | HIGH | NORMAL | LOW
   (default NORMAL; existing rows backfilled by column default). Set via the
   same PATCH; surfaced as flag glyph + color in list rows and chat header.
3. **Assign-to-member** — assign/unassign to any acting member (not just
   self). New minimal `GET /api/conversations/assignees` (id + name only, no
   emails — least-privilege split from ADMIN-gated /api/team). Assignee must
   be a Membership of the same org (validated server-side, cross-org id → 400).
   Existing `POST /assign` (assign-to-me) untouched — backward compatible.

## Design decisions

- **Filters go server-side** (`priority`, `assignedUserId=me|none|<id>`,
  `labelId`) — unlike the client-side channel filter, these are indexed
  columns/joins; the list query stays one round-trip and pagination-safe.
- **Label colors come from theme tokens** (AGENTS.md styling law): fixed key
  set `primary | destructive | warning | success | chart-1 | chart-3 | chart-5`
  rendered via `color-mix(in oklab, var(--token) 12%)` — auto dark-mode, no
  raw palette classes.
- **One PATCH endpoint** (`PATCH /api/conversations/[id]`) owns all three
  metadata fields (zod-validated, per-field audit events) — matches the
  action-route convention without tripling route count.
- **No per-user notification on assignment (deferred honestly)** — the
  Notification model is org-wide (no userId); faking "assigned to you" as an
  org broadcast would spam teammates. Revisit with per-user notifications.
- Audit: `conversation.assign` (existing, now carries assignee metadata),
  new `conversation.priority_set`, `conversation.labels_set`, `label.create`,
  `label.update`, `label.delete`.

## Do Not Modify

- `POST /api/conversations/[id]/assign` contract (existing tests + UI paths).
- Widget/public conversation APIs (labels are a staff-side concept).
- Inbox polling architecture (4s pollInterval, infinite query envelope).

## Acceptance criteria

- [x] Schema: Label + ConversationLabel + Conversation.priority; `db:push` green.
- [x] API: labels CRUD (role matrix), PATCH conversation (priority/assignee/labels),
      assignees list, list filters — all org-scoped, zod-validated, audited.
- [x] UI: filter row (priority + assignee selects, label chip row), row
      decorations (priority flag + label dots), details pane sections
      (assignment select, priority select, labels editor with create/delete).
- [x] i18n: every new string in BOTH ar + en dicts; parity check green.
- [x] Regression: new integration suite (happy paths + cross-org + role
      matrix + caps); full `bun run verify` green.
- [x] Browser QA: AR-RTL + EN, light+dark, 375/1440 — filters, label create,
      apply, priority set, assign-to-member golden paths; zero console errors.
- [x] Docs: TASKS.md SLICE-E, CHANGELOG, tracker index, mission reconcile.

## Verification

- `bun run verify` → exit 0: **441 passed / 2 todo** (vitest; 423 + 18 new
  from `tests/integration/inbox-collab.test.ts`: priority happy-path + audit
  row, zod rejections, assign/unassign, foreign-org user 400, VIEWER-assignee
  400, replace-set dedupe, foreign label 400 whole-reject, 11-label cap,
  cross-org 404 + VIEWER 403, label create/dup-409/org-scoped-list, off-token
  color 400, 50-org cap 429, manager rename + agent 403s, delete cascade,
  server filters priority/me/none/labelId, detail DTO fields, assignees
  projection id+name only + VIEWER excluded + VIEWER 403).
- `bun run i18n:check` → **1698 = 1698** (1662 + 38: 26 inbox + 4 priority
  labels + 7 color names + labelAdd fix; 2 unused keys pruned).
- `bunx tsc --noEmit` → 0 errors · `bun run lint` → 0 errors (20 known warnings).
- Live DB: `db:push` backfilled `priority=NORMAL` on all existing rows
  (verified via SQLite); demo org has 4 acting members + 1 VIEWER for the
  assignee matrix.
- Browser QA (agent-browser, demo login عبدالله/OWNER):
  - Filter row renders AR+EN (كل الأولويات/المُسند إليه ↔ All priorities/Anyone).
  - Label create golden path: popover → name + 7 token swatches (AR color
    names a11y-labeled) → create → toast أُنشئ التصنيف → chip row + picker entry.
  - Apply → toast تم تحديث تصنيفات المحادثة → red chip + X remove + row dots
    (row accessible name carries "التصنيفات: شكوى عاجلة").
  - Priority عاجل → toast تم تحديث الأولوية → flag glyph (destructive tint);
    row accessible name carries "الأولوية: عاجل".
  - Assign to نورة → toast أُسندت المحادثة إلى نورة القحطاني; "(أنت)" suffix on
    self; VIEWER خالد excluded from candidates (matches API test).
  - Server filters: priority=عاجل → 1 thread; label chip → 1 thread;
    assignee=غير مُسندة → assigned thread excluded.
  - Mobile 375: NO-OVERFLOW, details sections reachable via ⋯ → عرض التفاصيل.
  - Dark (app toggle, DARK class verified): chips/flag/token colors adapt.
  - Zero console errors / missing-key warnings on fresh reload.
  - Evidence: `audit/issue-122-*.png` ×10.

## QA-found fixes (landed in this issue)

1. `inbox.labelAdd` key referenced but missing from both dicts (rendered as
   the raw key) — caught by browser QA, added AR+EN.
2. Touch targets: filter chips / chip-X were 28px — bumped to the 44px mobile
   red line (`min-h-11 sm:min-h-7` / `size-11 sm:size-6` pattern).
3. Prisma `orderBy: { labelId: true }` invalid — replaced with
   `orderBy: { label: { createdAt: "asc" } }` (stable taxonomy order).

## Deferred (recorded, with reasons)

- Per-user "assigned to you" notification — the Notification model is
  org-wide (no userId); revisit with per-user notifications.
- Priority as a sort key (URGENT-first ordering) — v1 keeps lastMessageAt
  order (freshness); signal-only first, reorder when users ask.
- Teams/round-robin assignment — separate roadmap row (ISSUE-120 §2).
