---
name: "Migrate chat surfaces to shadcn chat primitives"
id: "ISSUE-044"
labels: ["epic:product-quality", "agent-ready", "priority:high"]
depends_on: ["ISSUE-041", "ISSUE-043"]
assignees: []
milestone: "v1.0-readiness"
github: ""
---

# ISSUE-044 — Migrate chat surfaces to shadcn chat primitives

## Overview
Chat is the core product surface (inbox handoff, agent playground, widget client) and is
fully hand-rolled: `src/components/shared/chat-bubble.tsx` + custom scroll/streaming
logic. The registry provides chat primitives (`@shadcn/message`: MessageScroller,
Message, Bubble, Attachment, Marker, Trace) with built-in stream-follow, anchoring and
jump-to-latest. Outcome: delete hand-rolled bubble/stick-to-bottom code; consistent
RTL-safe bubbles everywhere.

## Current State & Identified Gap
- `chat-bubble.tsx`: hand-rolled bubble divs (Bot/User/Note/Info icons, citations,
  rating row).
- Inbox view + `playground.tsx` + `chat/[publicId]/chat-client.tsx` each implement their
  own scroll containers/stream-follow.
- Skill rules violated: no MessageScroller ownership of scroll; custom marker rows.

## Target Files & Path Scope
- Create: chat primitive files under `src/components/ui/` (via
  `bunx --bun shadcn@latest add message` — verify exact item name first with `search`).
- Modify: `src/components/shared/chat-bubble.tsx` (becomes composition over Bubble),
  `inbox/inbox-view.tsx`, `agents/playground.tsx`, `chat/[publicId]/chat-client.tsx`.
- Do Not Modify: `chat-engine.ts`, streaming API contracts, message persistence.

## Detailed Technical Requirements
1. `MessageScroller` owns scroll behavior (stream follow + jump-to-latest); delete
   hand-rolled stick-to-bottom logic.
2. Rows: `Message` + `Bubble`; system notes/dividers → `Marker`; assistant activity
   (tool/status lines) → `Trace`/`TraceLine`.
3. Keep i18n + RTL: `textDirection()` logic must still apply per-message.
4. Preserve citation + CSAT rendering inside the Bubble content slot.

## Implementation Constraints
- Highest-risk issue in the shadcn epic: do it last, one surface per commit
  (playground → inbox → public widget client), browser-verify each.
- Widget client (`chat/[publicId]`) is public-facing — regression check via widget flow.

## Agent Self-Verification Commands
- `bun run test` · `bun run lint` · `bun run typecheck`
- Browser: send messages in playground, inbox handoff, and `/chat/[publicId]`;
  verify streaming follow + jump-to-latest + Arabic direction.

## Acceptance Criteria
- [x] No hand-rolled bubble divs or scroll-follow hooks remain.
- [x] Streaming works in all three surfaces; 138 tests green.

## Context & Hints for AI Agents
- If a primitive doesn't map cleanly (e.g. rating row), compose inside Bubble content —
  do not fork the primitive.

## Execution Notes (2026-11-06)
- Landed as 5 commits, one surface per commit per constraint:
  primitives (`98b648e`) → chat-bubble rebuild (`128be0f`) → playground (`c89adcb`) →
  inbox (`a245b46`) → public widget client (`7ff9acb`).
- `chat-bubble.tsx` is now a composition over `Message`/`Bubble`/`Marker` (citations +
  CSAT stay in the Bubble content slot); `textDirection()` still applied per-message.
- All three surfaces mount `MessageScrollerProvider autoScroll defaultScrollPosition="end"`;
  hand-rolled stick-to-bottom refs/effects deleted (rg: 0 remaining, comments only).
- Assistant activity/tool lines use `Marker`; no primitive forked.
- Browser-verified streaming end-to-end as demo owner and as public visitor:
  playground send → stream follow + citations [1][2][3]; inbox log renders marker +
  citations + composer; `/chat/public-demo` send → stream + CSAT row + handoff marker.
  Zero console errors; widget session/messages APIs 200.
- Verified: `bun run test` 138 passed + 2 todo · `bun run typecheck` 0 errors ·
  `bun run lint` 0 errors (1 benign font warning).
