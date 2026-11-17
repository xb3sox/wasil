# WAVE-E — Business ops modernization (senior frontend) — COMPLETE

## Scope (strict ownership — all held)
- src/components/app/leads/*, contacts/contacts-view.tsx, appointments/appointments-view.tsx,
  channels/channels-view.tsx, billing/billing-view.tsx, settings/* (view + 6 tabs),
  help/help-view.tsx, help-faq.ts (untouched — content unchanged)
- src/lib/i18n/dicts/{datafix,ops,exports,settingsfix,help}.ts

## Files changed (17)
1. leads/leads-view.tsx — CSV export passes status/q (API ignores them; honest success toast reuses exports.exportCsv+exportHint); self-guarding sheet wiring (LeadSheetBody owns Sheet); removed dir/Sheet imports.
2. leads/leads-table.tsx — Pagination wrapper dropped → bare ghost load-more; w-[170px]/w-[140px] → min-w-36 max-w-52 / w-full min-w-32 (skeleton too).
3. leads/leads-shared.ts — unchanged (PHONE_RE/EMAIL_RE already exported; single-file scope rule kept).
4. leads/lead-add-dialog.tsx — empty-name submit shows FieldError (datafix.nameRequired) + aria-invalid; submit Spinner size-4; autoComplete name/tel/email; name input focused on open; button enabled so Enter can reveal the error.
5. leads/lead-details-sheet.tsx — REWRITTEN: self-guarded Sheet (dirty info OR notes → local AlertDialog discard confirm w/ destructiveDialogAction); Field grammar; single-column grid; save buttons spin; saved-baseline dirty tracking (guard stays honest after save).
6. contacts/contacts-view.tsx — sheet Avatar size={44}; loaded-only hint line under StatCards (gated on hasNextPage, reuses datafix.loadedOnly); load-more min-h normalized.
7. appointments/appointments-view.tsx — mobile slot second line (md:hidden, inside name button); keyboard-accessible name button + row click → details Sheet (sm:max-w-md, side=dir pattern) with full service, slot, status + repeated transition actions (terminal ones reuse confirm dialog), notes, conversation link; load-more → bare ghost Button (no bordered footer); info Alert dismissible (localStorage wasil.apptHintDismissed); skeleton deduped via shared ApptHeaderCells (+ mobile line shape).
8. channels/channels-view.tsx — can(activeRole,"ADMIN") gate on connect submit (+ form handler keyboard path), sim send, disconnect (dialog only for admins; tooltip-gated disabled button otherwise, billing span pattern via local RoleGated); static "Available" badge → agent-count line (ch.agentsAvailable, same agentsQ, no new query); preview hint Badge → muted paragraph; DISCONNECTED StatusBadge above connect form.
9. billing/billing-view.tsx — Enterprise xl:col-span-4 band w/ max-w-md content; confirm dialog Spinner + plan buttons disabled while subscribe.isPending; aria-current="true" on current plan card; ledger migrated to DataTable (pageSize 0, stickyHeader, max-h-96, tokensIn/Out meta hidden lg:table-cell, footerNote cap, caption, emptyIcon Receipt); renewal date from activeOrg.planActivatedAt (Riyadh month-start, bl.renewalDate).
10. settings/settings-view.tsx — controlled tabs synced to location.hash (read on mount guarded incl. role, replaceState on change); TabsList scroll-slim overflow-x-auto flex-nowrap + shrink-0 triggers; IntegrationsTab next/dynamic ssr:false with labeled Spinner fallback (TabSpinner).
11. settings/workspace-tab.tsx — locale FieldDescription settingsfix.localeInstant; website type="url"; description maxLength 400 + live counter; form noValidate.
12. settings/team-tab.tsx — role SelectTrigger aria-label `${st.colRole}: ${name}`; invite dialog → FieldGroup/Field/FieldError; local EMAIL_RE (same literal as leads-shared, commented); invite-link row in bordered rounded-lg block + kbd (Ctrl+C) hint.
13. settings/security-tab.tsx — password form noValidate; both TOTP inputs → InputOTP (6 slots, digits filter, autoComplete one-time-code, dir=ltr wrapper); duplicated cancel/reset dialog logic extracted to local useResetOnClose hook.
14. settings/data-tab.tsx — live match indicator (Check/X icons, text-success/text-destructive, aria-live, datafix.matchYes/No); non-owner danger trigger = tooltip-gated disabled (AlertDialog only for owners — no dead 403 dialog); retention → Field + FieldDescription (retentionHint + localeInstant); dialog inputs Field grammar.
15. settings/audit-tab.tsx — action FilterChips (client-side filter, dynamic options from loaded data); cap footerNote settingsfix.auditCap; resourceRef title attr; table-shaped skeleton (4 cols); EmptyState/ErrRetry preserved.
16. settings/integrations-tab.tsx — key-name empty submit → FieldError settingsfix.nameRequired + aria-invalid (button stays enabled so Enter reveals it); keys list → 3-col grid sm+ (identity/status/actions, revoked-or-active Badge); webhooks list → 3-col grid lg+ with active Badge (success/secondary) beside Switch (Switch gained aria-label); mask dots aria-hidden.
17. help/help-view.tsx — SearchField default height (dropped h-11 rounded-xl); hits show category overline (text-3xs tracking-wide muted); one Accordion per category and one for hits (was one Accordion per FAQ); highlight() wraps matched terms in <mark class="bg-primary/15 text-foreground rounded-sm px-0.5"> in hit answers; COPY kept inline-bilingual (noted in file header).

## i18n keys added (ar+en parity verified: 1362 = 1362, scripts/i18n-check.ts OK)
- datafix: nameRequired, discardTitle, discardDesc, discardAction, matchYes, matchNo
- settingsfix: localeInstant, nameRequired, auditCap, copyKbdHint
- ops: bl.renewalDate, ch.agentsAvailable
- exports/help: no keys added (see honest notes below)

## Honest skips / notes
- exports.exportFiltered NOT added: GET /api/leads/export ignores query params (read the route) — using that toast would claim filtering works. Filters are still passed (harmless); success toast uses existing exports.exportCsv/exportHint copy ("all records").
- contacts sheet linked-lead rows NOT clickable: parent exposes no lead-open handler and store navigate() has no lead deep-link param (only agentId/conversationId) — wiring would fake it.
- security-tab session lastActive skipped: sessions DTO is {id, createdAt, expiresAt, current, device} — no lastActive; created+expiry already rendered.
- appointments sheet contact info: AppointmentDTO carries no phone/email — sheet shows customer/service/slot/status/created/notes/conversation only.
- help COPY stays inline (parity risk > benefit; help.ts dict untouched).
- Pre-existing tsc errors OUTSIDE my ownership remain: agents/agent-actions-tab.tsx, agents/agent-overview-tab.tsx, shared/markdown.tsx (not touched per strict ownership).

## Verification
- bunx tsc --noEmit → 0 errors in WAVE-E files (only the 3 pre-existing foreign errors above).
- bun run lint → 0 errors (11 warnings, none in WAVE-E files).
- scripts/i18n-check.ts → parity clean (1362/1362).
- Dev server note: platform auto dev.sh hit EADDRINUSE at init time and is not currently listening; not started manually per instructions.
