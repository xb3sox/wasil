# Task 2-a — mechanical file-split refactor (ISSUE-087 protocol) — work record

Agent: Task 2-a (frontend) · date: 2026-11-14

## What was done

Verbatim line-range extractions of 4 oversized UI files per the split plan, in
the required execution order (leads → auth → chat → shell). No logic, copy or
visual changes; all Arabic strings, comments (incl. DS-13 / ISSUE-057 /
QA-02 guard comments) and `.typing-dot` CSS usage byte-identical. Import
statements pruned per file to exactly what each file uses. No barrel files;
named exports only (chat-client keeps its default export). One-way layering
held: orchestrator → section files → shared/lib; section files never import
the orchestrator. Gates (lint/typecheck/tests) NOT run — left to the
orchestrator. Parse-only sanity pass (ts.transpileModule, no type checking)
run on all 27 touched files to catch JSX brace slips; all clean.

## Files created (28 new files, line counts)

1. leads-view split — src/components/app/leads/
   - `leads-shared.ts` (26): LEAD_STATUSES, sourceLabel, EMAIL_RE/PHONE_RE (+ their comment). Pure TS, no directive.
   - `leads-table.tsx` (224): LeadsTableSkeleton + LeadsTable (skeleton/data-table/pagination verbatim; useI18n() internal). Props: leads, leadsQ, canAgent, statusMut, deleteMut (whole mutation objects), onSelectLead, onRequestDelete. Mutation/query types spelled as UseMutationResult<LeadDTO, Error, {id; status}> / <{ok:true}, Error, LeadDTO> / UseInfiniteQueryResult<InfiniteData<{leads; hasMore}>, Error>.
   - `lead-details-sheet.tsx` (287): LeadSheetBody verbatim incl. optimistic-rollback statusMut (separate instance kept). `key={lead.id}` remount stays in parent.
   - `lead-add-dialog.tsx` (164): AddLeadDialog verbatim, props open/onOpenChange.
   - leads-view.tsx stays 270: orchestrator (queries, both mutations, filters, exportCsv, ErrRetry + empty states, Sheet/AlertDialog wrappers, PageHeader, dedupe memo). `export function LeadsView` unchanged; query keys unchanged; skeleton+table+pagination replaced by <LeadsTableSkeleton/> / <LeadsTable .../>.

2. auth-panel split — src/components/app/auth/
   - `url-params.ts` (46): authErrorField (+ doc), urlParam, cleanUrlParams. Pure TS.
   - `feedback.tsx` (39): Feedback + ISSUE-057 comment.
   - `demo-panel.tsx` (110): DEMO_ACCOUNTS/DEMO_ROLE_ICONS verbatim; owns demoRole/copiedPw locally; props busy, onDemoLogin.
   - `auth-fields.tsx` (157): the four field blocks verbatim; ids auth-email-error/auth-password-error/auth-2fa + aria-describedby pairing byte-identical; exports AuthMode (moved here — section files must not import the orchestrator) + AuthFormState.
   - `create-org-panel.tsx` (94): CreateOrgPanel verbatim.
   - auth-panel.tsx stays 340: all flow state/effects (QA-02 mode initializer from server deepLink untouched), applyMe/finish/submit, headings, brand header, form-wide Feedback instances, submit/back/mode-switch; `export { CreateOrgPanel } from "./auth/create-org-panel"` re-export so app-root.tsx compiles unchanged; AuthDeepLink type stays. marketing/login-view.tsx import site untouched.

3. chat-client split — src/app/chat/[publicId]/
   - `chat-session.ts` (238): ChatMsg/SessionInfo/ThreadMessage/ThreadResponse + SharePageConfig, SS_KEY, LANG_KEY, POLL_MS, ESCALATION_MARKERS (Arabic byte-identical), SSE_ERROR_COPY + sseErrorCopy, newId, getVisitorId, loadSavedSession, saveSession, fetchThread, isEscalationNotice, rowToMsg, readSse. Pure TS, no directive.
   - `chat-chrome.ts` (26): CHROME + DS-13 documented-exception comment. Pure TS.
   - `chat-icons.tsx` (53): SendIcon/ThumbIcon/DownloadIcon/UsersIcon/TypingDots ('use client' line 1; .typing-dot usage verbatim).
   - `chat-header.tsx` (73), `chat-messages.tsx` (148), `chat-composer.tsx` (127): JSX blocks verbatim; rate/send/downloadTranscript/applyLang/setBootNonce arrive as onRate/onSend/onDownload/onToggleLang/onRetryBoot props.
   - chat-client.tsx stays 426: doc comment, all state/effects/callbacks (effects NOT extracted — ref-closure coupling preserved), skip link + wrapper, composition; `export type { SharePageConfig } from "./chat-session"` re-export keeps `import ChatClient, { type SharePageConfig } from "./chat-client"` working. assistantTint/assistantBorder useMemos stay in parent.

4. app-shell split — src/components/app/shell/
   - `nav-config.ts` (69): NavItem, NAV, MIN_ROLE_BY_VIEW (still DERIVED from NAV — invariant comment preserved), isPlatformGated, GROUP_LABEL, ROLE_KEY. Pure TS (icon refs, no JSX).
   - `view-host.tsx` (104): LocalizedPageSpinner + all 9 dynamic() declarations (ssr:false + identical chunk boundaries; paths adjusted ./→../), ViewHost = ViewErrorBoundary + view switch. Eager views imported from ../agents|knowledge|inbox.
   - `notifications-bell.tsx` (144), `user-menu.tsx` (97, self-contained logout: api.auth.logout + qc.clear() + store reset), `org-switcher.tsx` (82, memberships dropdown + single-org fallback + error-retry row; BrandMark row stays in parent), `sidebar-nav.tsx` (66, grouped nav + escalation badge; groups const moved with the nav), `usage-card.tsx` (76), `trial-banner.tsx` (67, ROW rendering only; Banner type moved here, computation + dismissedBanner state stay in AppShell).
   - app-shell.tsx stays 345: store selectors, usage/memberships/notifQ queries (notifQ stays — sidebar badge derives from it), handlers, URL⇄view + role-guard effects, switchOrg, banner computation, sidebar composition (legal links stay), layout skeleton, topbar. `export function AppShell` unchanged; MIN_ROLE_BY_VIEW remains the single source for nav filtering + deep-link guard.

## Files modified (4): the four targets above only. No other file touched (verified via git status; sibling agents' files untouched).

## Deviations from plan (mechanical necessities, all behavior-identical)

1. SharePageConfig physically lives in `chat-session.ts` (chat-client re-exports it) — otherwise header/messages/composer would have to import the orchestrator, violating one-way layering. page.tsx import site unchanged.
2. `onDemoLogin(role, landing)` takes two args (plan shorthand said "(role)") — `landing` lives in panel-owned DEMO_ACCOUNTS while finish()/router live in the orchestrator. Parent's demoLogin does exactly the old inline `finish(...).then(replace)` chain; panel keeps `.finally(() => setDemoRole(null))`.
3. AuthMode type moved to auth-fields.tsx (exported) for the same layering reason; orchestrator imports it.
4. usage-card recomputes `usageRatio` locally (same expression the parent keeps for the banner computation) — the plan's prop list (usage, plan, activeRole, onUpgrade) doesn't include it.
5. TrialBanner resolves `navigate("billing")` internally via useApp (plan prop list: banner, onDismiss, canUpgrade only); the banner CTA comment in the parent's TrialBanner usage is unchanged.
6. Extracted JSX blocks whose original parent position was "among siblings" (chat header/messages/composer, bell Popover) render inside a neutral `<>` fragment so the section files have a single root; DOM output identical. usage-card's conditional expression dropped the JSX `{}` braces that were only valid inside children position.
7. top-of-file section banner comments ("── sheet body…", "── manual add dialog…", "── Inline icons…") moved with their blocks; the ViewErrorBoundary JSX comment became a `//` comment above the element inside ViewHost (same content/position).
8. `type LeadPage = { leads: LeadDTO[]; hasMore: boolean }` alias added in leads-table for the leadsQ prop; matches api.leads.listPage exactly.

## Pre-existing issues noticed (NOT fixed, per protocol)

- chat-client.tsx `readSse` uses `res.body!` non-null assertion (guarded by caller's `if (!res.ok || !res.body)` in send, but fetchThread/boot callers don't touch it) — safe as used, flagged for awareness.
- leads-view duplicate statusMut logic (list vs sheet) is intentionally separate per plan; noted as designed duplication.
- notifications-bell receives `lang` prop while getting `t` from useI18n() itself — mixed sourcing kept exactly as planned.
- `agent-ctx` directory is at project root (/home/z/my-project/agent-ctx), not filesystem root.
