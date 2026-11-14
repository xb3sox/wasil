---
name: "Help center & onboarding content"
id: "ISSUE-026"
labels: ["epic:product-quality", "agent-ready", "production-grade", "priority:medium"]
depends_on: []
assignees: []
milestone: "v1.0-readiness"
---

# ISSUE-026 — Help center & onboarding content

## Overview
The help center (`src/components/app/help/help-view.tsx`, search-first) answers initial
FAQs, but coverage of real user questions is thin, and the onboarding checklist offers no
contextual links into help. Outcome: a content map from real user questions, 5–10 new
AR+EN articles per the copy standard, contextual links from onboarding/empty states, and
search synonyms for variant phrasings.

## Current State & Identified Gap
- Help center is a standalone tab (`src/app/help/page.tsx`) rendering
  `help-view.tsx`: search box filters FAQs live; content lives as self-paired AR/EN
  records (`CATEGORIES: Record<"ar"|"en", Cat[]>`, help-view.tsx:26) — parity is
  structural, but coverage is ~a dozen FAQs.
- Onboarding API (`src/app/api/onboarding/route.ts:20-28`) derives real steps from org
  data — `createAgent → addKnowledge → testAgent → publishWidget → connectWhatsapp →
  inviteTeam` — never fabricated; none link to a matching help article.
- Empty states live in view components (`src/components/app/*`); they surface
  "nothing here" without a path to the answer.
- Copy standard: concise, AR-first, verb-first CTAs, 1–2 line answers (commit 475f2ea);
  terminology محادثة / وكيل — never دردشة / بوت (D11; ISSUE-022 ban-list).

## Target Files & Path Scope
**Create:**
- `docs/help-content-map.md` — real user questions → article mapping, evidence source
  per row (demo sessions, support conversations, onboarding drop-off).
- 5–10 new AR+EN articles added to `help-view.tsx` categories; topics chosen from the
  map (likely: agent creation, knowledge sources, WhatsApp connect, widget embed,
  quota/billing, team invites).
**Modify:**
- `src/components/app/help/help-view.tsx` — new articles in the existing paired-record
  structure; search synonyms for top queries (AR+EN) so variant phrasings match; keep
  the search-first pattern and category grouping intact.
- `src/components/app/*` empty states + onboarding step rendering — contextual link per
  step/empty state pointing to the matching article, both languages.
- `src/app/help/page.tsx` — only if routing/deep-link anchors are needed for
  contextual links (e.g. `/help#article-id`); no design change.
**Do Not Modify:**
- Onboarding data derivation (`route.ts` step logic is real-data-driven — don't
  fabricate steps), dict key names (D11 — add keys only, never rename), widget embed
  snippet itself (ISSUE-025 authors it; this issue links it), copy tone (475f2ea).

## Detailed Technical Requirements
1. Every new article exists as an AR+EN pair in the same record — no English-only
   stubs; strings respect the concise copy standard (verb-first, 1–2 line answers).
2. Search matching must hit the new articles: verify each article's target question AND
   one synonym variant matches via the search box; synonyms live with the article data.
3. Contextual links: onboarding steps and the relevant empty states link to the article
   (anchor or query param); links are language-aware (dict-driven where the surrounding
   component is dict-driven, paired records where it follows help-view's pattern).
4. Content map precedes writing: every article traces to a real question with evidence;
   no invented FAQs.
5. If any string moves into `src/lib/i18n/dicts/`, add keys to both `ar` and `en`
   (pass ISSUE-022's `i18n:check`); prefer the local paired-record pattern already in
   help-view.tsx to avoid unnecessary dict churn.

## Implementation Constraints
- Sandbox rules (D18b): no `next build`, no dev-server restarts; verify in-browser
  against the running dev server using the demo org (`demo@wasil.ai`, D10).
- Out of scope: CMS or a third help locale, ticketing integration, widget embed snippet
  (ISSUE-025), a11y mechanics (ISSUE-023 owns focus/aria — just don't regress them).

## Agent Self-Verification Commands
```bash
bun run lint && bun run typecheck
bun scripts/i18n-check.ts 2>/dev/null || echo "checker lands in ISSUE-022 — run parity manually then"
rg -n "دردشة|بوت" src/components/app/help/        # must be empty (terminology law)
rg -c "faqs:" src/components/app/help/help-view.tsx   # categories present; count grew
# manual browser pass (paste in PR): search each article's question + 1 synonym → match;
# switch language → AR+EN pair visible; click each onboarding link from demo org → lands right
```

## Acceptance Criteria
- [ ] `docs/help-content-map.md` maps real questions → articles with evidence sources.
- [ ] 5–10 new AR+EN articles live in help-view, following the copy standard; language
      switch shows both halves of every pair.
- [ ] Each onboarding step and targeted empty state links contextually to its article in
      both languages (verified from a fresh demo org).
- [ ] Search hits every new article by target question and one synonym.
- [ ] No banned terminology; no dict keys renamed; `bun run lint` 0 errors ·
      `typecheck` exit 0 · ISSUE-022 checker green once available.

## Context & Hints for AI Agents
- The help view is the product's self-service pattern (search-first, task-categorized,
  quick-action cards, visible escalation) — new content must fit that structure, not
  redesign it.
- Write Arabic first, then the EN pair — the product is AR-first and the EN is a
  translation of the same instruction, not a rewrite.
- Pitfall: help strings in help-view.tsx are NOT in dicts/ — don't "fix" that
  inconsistency in this issue; follow the local pattern and note it for future cleanup.
- Related: ISSUE-022 (parity checker + ban-list), ISSUE-025 (embed snippet to link),
  ISSUE-023 (a11y for new links), DECISIONS D10/D11.

## Acceptance Criteria — RESULT
- [x] `docs/help-content-map.md` maps real questions → articles with evidence
      sources (onboarding step derivation, demo-org empty states, feature
      surfaces, ISSUE-026 scope list — evidence type named per row).
- [x] 7 new AR+EN articles (test-agent, pause-agent, agent-language,
      handoff-inbox, invite-team, quota-exceeded, two-fa) → corpus 9 → 16,
      all paired records with same ids; language switch shows both halves.
- [x] All 6 onboarding steps + agents/knowledge/channels empty states link
      contextually via `navigate("help", { helpQuery: faq.q[lang] })` —
      HelpView opens pre-filtered to the matching article (verified live).
- [x] Search hits every new article by target question AND one synonym
      (verified: AR "ايقاف مؤقت" → pause-agent; EN "playground" → test-agent).
      Synonyms live with the article data (`syn` pair on HelpFaq).
- [x] No banned terminology (`rg دردشة|بوت` on help surfaces → empty); no dict
      keys renamed (added only `common.helpGuide` AR+EN); lint 0 · typecheck 0 ·
      tests 149/149 · i18n parity 1242/1242 keys.

## Execution record (2026-11-07)

- Branch `content/issue-026-help-onboarding`.
- Corpus: `HelpFaq.syn?: Bi` added; 7 new articles + synonyms on 9 existing;
  `HELP_STEP_ARTICLE` map (6 onboarding steps → article ids) + `helpFaqById()`.
- Deep-link mechanism: store `helpQuery` state; `navigate`/`applyNavigation`
  carry `helpQuery`; **bug caught in browser verification**: navigate()'s final
  `set()` bypassed applyNavigation and dropped the query — fixed, re-verified.
- HelpView: search box seeds from `helpQuery` per mount; haystack now includes
  `syn`. Public /help page inherits new articles automatically (grep count 2).
- Overview checklist: 6 step rows each gained a "دليل مساعدة" ghost icon-button
  (CircleHelp) next to Start/done. Empty states: agents (create-agent article),
  knowledge (add-knowledge), channels (embed-widget) gained contextual buttons.
- Empty-state links verified structurally + via the identical navigate
  mechanism (demo org is populated, so empty states don't render live there).
- Browser evidence (agent-browser): checklist renders 6 help buttons → click
  deep-links into HelpView with searchbox prefilled ("كيف أنشئ أول وكيل؟") and
  the article hit; AR synonym hit; EN toggle shows all pairs + "Help Center";
  EN synonym hit; public /help serves new articles; console clean (only Fast
  Refresh logs); mobile 390px NO_HSCROLL.
