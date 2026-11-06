# 026 — Help center & onboarding content expansion

| | |
|---|---|
| **Epic** | EP6 — Product quality |
| **Labels** | `docs` `quality` |
| **Priority** | P2 |
| **Estimate** | M |
| **Depends on** | — |

## Problem
The help center (`src/components/app/help/help-view.tsx`, search-first) answers initial
FAQs, but coverage of real user questions is thin, and the onboarding checklist
(`/api/onboarding`: createAgent → addKnowledge → testAgent → publishWidget →
connectWhatsapp → inviteTeam) offers no contextual links into help. New content must follow
the copy standard: concise, verb-first CTAs, 1–2 line answers (475f2ea pass).

## Context
- Standalone tab: `src/app/help/page.tsx`; onboarding steps derive from real org data in
  `src/app/api/onboarding/route.ts` (never fabricated)
- AR+EN required for every string (D11); terminology محادثة / وكيل — never دردشة / بوت
- Empty states live in the view components (`src/components/app/*`) — the link points from there
- Source of truth for topics: real demo sessions, support conversations, onboarding drop-off

## Acceptance criteria
- [ ] Content map written (`docs/help-content-map.md`): real user questions → article, with the evidence source listed per row
- [ ] 5–10 new AR+EN articles in the help view following the copy standard — topics chosen from the map (agent creation, knowledge sources, WhatsApp connect, widget embed, quota/billing, team invites as likely candidates)
- [ ] Onboarding/empty states link contextually to the matching article, per step, in both languages
- [ ] Search synonyms added for the top queries (AR+EN) so variant phrasings hit the right article
- [ ] All new strings pass i18n parity and the terminology ban-list (issue 022 script)

## Out of scope
- CMS or a third help locale, ticketing integration, the widget embed snippet itself (025 authors it; this issue links it)

## Verification
- `bun run lint && bun run typecheck && bun scripts/i18n-check.ts`
- Manual: type each new article's target question and one synonym into the help search box → the article matches; language switch shows the AR+EN pair
- Click each onboarding-step link from a fresh demo org (`demo@wasil.ai`) → lands on the right article

## References
- `src/components/app/help/help-view.tsx`, `src/app/help/page.tsx`, `src/app/api/onboarding/route.ts`
- DECISIONS D10/D11, copy-standard pass (commit 475f2ea), issues 022 (parity script) and 025 (embed snippet)
