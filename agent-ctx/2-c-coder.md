# Task 2-c — Inbox / Leads / Appointments views + inbox dictionary

Agent: 2-c coder · Date: session · Status: ✅ complete

## Files written (only the 4 owned files)
1. `src/components/app/inbox/inbox-view.tsx` — `InboxView` (flagship 3-pane) + local `LeadCreateInline`
2. `src/components/app/leads/leads-view.tsx` — `LeadsView` + `LeadSheetBody` (keyed remount) + `AddLeadDialog`
3. `src/components/app/appointments/appointments-view.tsx` — `AppointmentsView`
4. `src/lib/i18n/dicts/inbox.ts` — fully replaced. **108 leaf keys per language (216 strings), ar/en parity verified programmatically.** Roots: `inbox` (55 keys), `biz.leads` (30), `biz.appointments` (23). Entity status labels intentionally reuse core `status.*`.

## Contracts honored
- Query keys exactly: `["conversations", filters]`, `["conversation", id]`, `["messages", id]`, `["leads", filters]` (inbox details uses `["leads", {}]`), `["appointments", status|“ALL”]`. Precise invalidations (`["leads"]`, `["appointments"]` prefixes, per-id conversation/messages).
- Polling: conversations list, conversation detail and messages all `refetchInterval: 4000`.
- Role gating via `can(activeRole,"SUPPORT_AGENT")` for: reply/composer, takeover, resumeAi, resolve, assign, lead status/notes/create/edit, appointment transitions. VIEWER gets read-only (StatusBadge fallbacks, hint banner on ESCALATED).
- RTL: only logical utilities (ps-/pe-/ms-/me-/border-e/border-s/start-/end-); directional icons use `flip-rtl` (ArrowLeft, Send, MessageSquareText). No blue/indigo/hex; semantic tokens only (`bg-primary`, `bg-warning/10`, `bg-accent`, `bg-destructive`…).
- All strings via `t()`; skeletons + EmptyState for loading/error/empty everywhere; lists scroll via `scroll-slim` + min-h-0/flex-1 or max-h panes.
- Toasts: success + `errorMessage(err)` destructive on every mutation.

## InboxView implementation notes
- Pane visibility classes: list `pane==="list" ? flex : hidden md:flex`; chat `pane==="chat" ? flex : hidden md:flex`; details `pane==="details" ? flex : hidden lg:flex` → lg=3 panes, md=list+chat, mobile single-pane with back buttons (`md:hidden` back from chat / details button, `lg:hidden` back from details). Deep-link consumed once from `useApp().conversationId`, cleared via `navigate("inbox")`, initial pane forced to "chat".
- Height: `h-[calc(100dvh-5.5rem)] sm:h-[calc(100dvh-6.5rem)]` (topbar h-14 + shell p-4/p-6), `min-h-[520px]`.
- Status filter maps ALL→no server param (OPEN included in الكل); channel WIDGET→server param, "واتساب" groups WHATSAPP+WHATSAPP_SIM client-side; q debounced 300ms server-side.
- Status dots: AI_HANDLING=primary, ESCALATED=destructive+pulse, HUMAN_HANDLING=warning, RESOLVED=muted, OPEN/WAITING=secondary+ring. ESCALATED rows get AlertTriangle.
- Composer: Enter=send / Shift+Enter=newline (IME-safe via `isComposing`), note toggle Switch → warning-tinted textarea + "إضافة ملاحظة"; hidden when RESOLVED (banner + "إعادة فتح"→resumeAi) or for VIEWER (ESCALATED shows hint banner). TypingDots shown when AI_HANDLING && last message is VISITOR.
- Auto-scroll sticks to bottom only when user is within 140px of bottom (stick ref, reset on conversation switch/send).
- Details pane: contact card (name/phone ltr/created), destructive-soft escalation Alert, assignment card ("مُسند إلى {name}" / "أسند لي"), lead card (inline status Select or create Collapsible mini-form), appointment requests filtered by conversationId with StatusBadge.

## LeadsView / AppointmentsView notes
- Leads: status chips + debounced search, responsive table (secondary cols hidden md/lg), inline status Select (stopPropagation so row-click doesn't fire), row → Sheet on logical end side (`dir==="rtl" ? "left" : "right"`), notes textarea with save (disabled until dirty), "فتح المحادثة" → `navigate("inbox",{conversationId})`, manual-add Dialog. 5 skeleton rows.
- Appointments: chips الكل+5, info Alert (primary-tinted, `[&>svg]:text-primary`), table with slot `fmtDate · HH:mm`(safe HH:mm parser) + "توقيت الرياض", actions dropdown by transition map (REQUESTED→CONFIRMED/REJECTED/CANCELLED, CONFIRMED→COMPLETED/CANCELLED), destructive items tinted. Gated to SUPPORT_AGENT.

## Deliberate deviations (flagged)
1. **Back arrow**: spec said `ArrowRight flip-rtl`; implemented `ArrowLeft flip-rtl`. `flip-rtl` only applies under `[dir="rtl"]`, so ArrowRight+flip would point left in RTL (forward direction) and right in LTR (also forward) — wrong in both. ArrowLeft+flip renders ← in LTR / → in RTL, the native Saudi back-arrow pattern. All other directional icons follow the flip-rtl rule.
2. **"رفع"** in REQUESTED actions interpreted as **"رفض" (REJECTED)** — treated as a typo; dict key `biz.appointments.reject`.
3. Sheet `side="end"` doesn't exist in the shadcn Sheet (physical sides only) → computed `dir==="rtl" ? "left" : "right"`.
4. `fmtTime` from format.ts can't parse raw `"HH:mm"` preferredTime strings (Invalid Date) → local `fmtPreferredTime` helper in inbox + appointments views.
5. ConversationDTO has no last-message preview field → rows show name + channel/agent meta + relative time (per spec fallback).

## Contract gaps noticed (for coordinators — not modified, files are read-only contracts)
- `src/components/shared/ui-bits.tsx` — `STATUS_VARIANT` emits `"success"`/`"warning"` but `ui/badge.tsx` has no such variants (tsc TS2322; silently renders base variant at runtime). Badge needs `success`/`warning` variants or the map needs trimming.
- `src/components/app/app-shell.tsx` uses `usage.data.usedMessages` but `UsageSummary` has `messages` (TS2551 ×3) — sidebar usage meter will crash that render path.
- `src/lib/i18n/index.tsx:56` fails `react-hooks/set-state-in-effect` (pre-existing; makes repo `bun run lint` exit 1 — my 4 files are clean).
- `ConversationDTO` lacks contact email + last-message preview; `LeadDTO.source` union is undocumented (I map AGENT/MANUAL/WIDGET/WHATSAPP(SIM)/CONVERSATION with raw fallback).
- `AppointmentDTO.timezone` exists but UI copy hardcodes "توقيت الرياض" per spec.

## Verification
- `bunx tsc --noEmit`: **0 errors in my 4 files** (remaining errors are pre-existing in other owners' files: app-shell, ui-bits, agents-view, lib/server/*, examples).
- `bun run lint`: only pre-existing i18n/index.tsx error + layout.tsx font warning; **my files contribute zero findings**.
- `GET /` compiles & returns 200 on dev server; `/api/auth/me` still 404 (backend not built yet) so views render their loading/error/empty states correctly until Task 3 lands.
