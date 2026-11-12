# Audit R4 — Coverage matrix (frozen 2026-11-12)

Round 4: RTL & Arabic-completeness audit. Three parallel read-only auditors
(R4-A app/marketing/app-pages views, R4-B i18n + locale formatting + plurals,
R4-C UI kit + shared + CSS layer + hidden-physical-class scanner) followed by
a central fix pass and an independent verifier that re-tested every hunk.
Status legend: INSPECTED | TESTED | FIXED | BLOCKED | NOT EXECUTED | NOT APPLICABLE.

## Inventory & coverage

| Area | Scope | Status | Notes |
|---|---|---|---|
| App views (20 files: overview, inbox, leads, appointments, agents, channels, knowledge, analytics, settings, billing, platform, help, wizard, playground, source-manager, auth-panel, app-shell, app-root) | full read, category greps | INSPECTED | 0 unpaired physical classes; state/mutation-only regions greped, not line-read |
| Marketing components (7: landing, hero, hero-chat, sections, site-header, login-view, legal-page) | full read | INSPECTED | 1 fix (login-view brand aria) |
| App pages (11 .tsx: page, login, help, not-found, error, global-error, loading, legal ×2, chat/[publicId] ×2) | full read | INSPECTED | 2 fixes (error.tsx digest span, chat-client flip-rtl) |
| UI kit (56 files) | full read + zero-import check | INSPECTED | 36 used OK / 16 orphan (16th = item.tsx etc.); 6 files FIXED |
| Shared components (4: brand-mark, chat-bubble, ui-bits, view-error-boundary) | full read | INSPECTED | clean |
| globals.css | full read | INSPECTED | clean — only intended [dir=rtl] rules; flip-rtl↔v4 transforms compose |
| i18n dicts (15 modules, AR 1208 = EN 1208 keys) | script-deep-compared + value audit | TESTED | parity green; 5 values FIXED (Arabic-Indic digits); crawler +2 keys |
| i18n runtime (index.tsx lookup/fallback/pluralAr) | read + adversarial value-vs-key sweep (2420 leaves) | FIXED | dev-only raw-key warn added |
| Locale formatting (format.ts, platform.ts, chart.tsx, calendar.tsx) | call-site sweep | FIXED | chart tooltip locale per lang; format.ts verified consistent |
| Arabic plurals (pluralAr sites: app-shell, leads, appointments, wizard, source-manager, analytics) | call-site audit | FIXED | crawler crawl toast routed through pluralAr (+Few keys) |
| Mixed-direction content (60+ dir="ltr" wraps, emails/phones/URLs/code) | sweep + spot read | INSPECTED | house pattern solid; error.tsx digest label FIXED |
| Help FAQ bidi (AR dev answers) | read + browser render | FIXED | U+2066/U+2069 isolates around code tokens |
| Hidden physical classes repo-wide | scanner: 238 files → 13 raw hits | TESTED | 8 known-good clusters documented; 5 real → all fixed |
| Radix dir propagation (DirectionProvider, sonner, popper kits) | code + node_modules verified | INSPECTED | no hardcoded dir="ltr" in any kit |
| Browser verification (AR/EN × desktop/mobile 390×844) | landing, /help dev FAQ, overview, agents→detail, analytics chart+tooltip+calendar range, mobile | TESTED | screenshots in /tmp/r4-*.png; ExternalLink transform matrix(-1) verified via computed style |
| Regression pins (i18n-parity 24 + new i18n-numerals 15) | vitest | TESTED | 259/259 green |
| Backend/API/security/quota (frozen contracts) | diff-scoped check | NOT APPLICABLE | zero backend changes this round (R1–R3 coverage stands) |
| navigation-menu motion pair (slide-in-from-right/left-52) | orphan kit, upstream shadcn limitation | NOT APPLICABLE | documented in ISSUE-065; revisit if adopted |
| Docker/Postgres/Redis-load hardening | unchanged | NOT EXECUTED | carried residual risk from ISSUE-034/010 — needs real staging |
