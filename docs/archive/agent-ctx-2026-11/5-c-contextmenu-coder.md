# Task 5-c — ContextMenu adoption on inbox list rows — work record

Agent: W3 (Task ID 5-c) · files owned: inbox-list-pane.tsx + inboxfix.ts only

## Findings first (they shaped the scope)
- Read inbox-view.tsx (read-only): ALL conversation actions (takeover / resumeAi /
  resolve / assign) are owned by InboxView via `actionMut` and rendered ONLY in
  the chat pane header buttons + <lg MoreVertical DropdownMenu (inbox-chat-pane
  lines ~195-256) and the details pane. Several run behind confirm dialogs
  (resumeAi, resolve) and permission/status gates (canAgent / showHumanActions).
- The list ROW (inbox-list-pane.tsx) exposes exactly ONE handler: the row
  `<button onClick={() => onSelect(c.id)}>` (selectConversation). There is NO
  row-level MoreVertical dropdown — the mission's hypothesis about one was
  false; the MoreVertical menu lives in the chat pane header.
- Conclusion per mission rules ("menu items can only call the exact same
  handlers the row already exposes" + honest skip): context menu ships ONLY
  "Open conversation" → `onSelect(c.id)`. Assign/resolve/takeover are NOT
  mirrored — they are not row actions, and wiring actionMut into the pane
  would require editing inbox-view.tsx (not owned) + inventing row affordances.

## Changes
### src/components/app/inbox/inbox-list-pane.tsx
- Line 12: lucide import adds `MessageSquare`.
- Line 14: new import `ContextMenu, ContextMenuContent, ContextMenuItem,
  ContextMenuTrigger` from `@/components/ui/context-menu` (kit now has its
  first consumer).
- Lines 148-219: each row `<button>` wrapped in `<ContextMenu>` +
  `<ContextMenuTrigger asChild>`; `<ContextMenuContent>` after the trigger
  with ONE `<ContextMenuItem onSelect={() => onSelect(c.id)}>`:
  `<MessageSquare className="flip-rtl" aria-hidden />` +
  `t("biz.leads.openConversation")`. Explainer comment documents the parity
  scope and the honest skip.
- Everything else untouched: row onClick/aria-current/focus-ring classes,
  sr-only status span, unread dot, ESCALATED AlertTriangle, preview line,
  filters, skeletons/ErrRetry/EmptyState branches, load-more ghost button,
  ScrollArea overscroll wiring.

### src/lib/i18n/dicts/inboxfix.ts
- ZERO changes. No new strings were genuinely missing: the exact action key
  already exists — `biz.leads.openConversation` (AR "فتح المحادثة" / EN
  "Open conversation", inbox.ts:100/234) — and cross-surface reuse of that key
  is precedented (appointments-view.tsx:568, lead-details-sheet.tsx:340 use it
  for the identical action). Adding `inboxfix.open*` would duplicate it
  (violates "do not duplicate keys").

## Kit + RTL audit (ui/context-menu.tsx — read-only for me)
- `variant="destructive"` IS supported by the kit (ContextMenuItem
  `variant?: "default" | "destructive"`, data-[variant=destructive] classes) —
  noted for future waves; not used here (no destructive row action exists).
- RTL: logical utilities only (ps-8 inset, pe-2/ps-8, ms-auto shortcut +
  sub-chevron, start-2 indicator) and the sub-trigger chevron already carries
  `ms-auto rtl:-scale-x-100` — identical to the repo's dropdown-menu.tsx
  reference pattern (its line 219). No physical left/right utilities → no kit
  fix required. The `dark:` class inside the kit file is upstream shadcn code;
  I added no dark:/raw-hex/physical classes in my files.
- My addition mirrors the repo's existing open-conversation affordances:
  MessageSquare + `flip-rtl` (globals.css:214 `[dir="rtl"] .flip-rtl`).
- Radix internals verified (node_modules dist): Trigger renders via asChild
  (no wrapper DOM — stays `li > button`), only reacts to `contextmenu`
  (preventDefault + open) and a 700ms touch/pen long-press; adds only
  data-state/data-disabled + `WebkitTouchCallout: none`; no aria-haspopup, so
  the row button's SR semantics are unchanged. Content renders in a Portal →
  not clipped by the ScrollArea viewport.

## Keyboard / a11y
- Row keeps Tab focus, Enter/Space primary open, aria-current, focus ring.
- Context menu is additive: right-click (mouse), Shift+F10 / Menu key on the
  focused row (browsers dispatch a contextmenu event → Radix opens), 700ms
  touch long-press (Radix built-in). Left click never hijacked.
- 44px touch targets of existing row controls untouched (row button height
  unchanged; load-more keeps min-h-11).

## Verification (actually run)
- `bunx tsc --noEmit` → exit 0, no output.
- `bunx eslint src/components/app/inbox/inbox-list-pane.tsx src/lib/i18n/dicts/inboxfix.ts`
  → exit 0, no errors/warnings.
- Not run (forbidden): bun run dev / build / test. No git commits; issues/ and
  CHANGELOG untouched.

## Gaps / risks (honest)
- Single-item context menu: correct per parity rule, but low density — if a
  future wave promotes row actions (assign/resolve), the kit + destructive
  variant are already in place; it would need actionMut passed via new props
  from inbox-view.tsx (parent edit, outside my ownership).
- Touch long-press now opens the menu (Radix default); on some browsers a
  long-press that opened the menu may still synthesize a click → worst case
  the row ALSO selects (harmless: selection is the row's primary action).
- iOS Safari does not fire contextmenu for arbitrary long-presses on buttons;
  touch users there keep the tap-to-open path only (menu is desktop/Android
  power-user parity — acceptable, additive-only by design).
