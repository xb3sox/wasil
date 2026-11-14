---
name: "Minimal, clear, concise app content"
id: "ISSUE-057"
labels: ["epic:content", "priority:high", "design-system"]
depends_on: []
assignees: []
milestone: "v1.0-readiness"
---

# ISSUE-057 — Minimalism pass: short, plain, easy copy (AR-first + EN parity)

## Overview
User directive: minimal/clear/concise/simple content everywhere. Marketing +
onboarding copy trends long (marketing.ts AR ≈ 9.6K chars). Rewrite copy to
one-line facts: short sentences, plain words, no filler — meaning preserved.

## Scope
**Modify:** `src/lib/i18n/dicts/marketing.ts` (hero subline ≤1 sentence; feature
card descriptions ≤12 words; solutions/pricing/FAQ one-liners; CTA labels 1-2
words), `help.ts` + onboarding strings in `core.ts`/`ops.ts` (short imperative
sentences). Landing section headings may tighten but keys **never renamed**
(i18n discipline) — values only.
**Keep intact:** prices, plan limits, feature names, legal texts, error codes,
AR/EN parity (i18n:check script must pass).
**Do Not Modify:** layout/components in this issue (pure copy), `dicts/agents|inbox|…`
beyond onboarding strings listed.

## Acceptance Criteria
- [x] Marketing copy visibly shorter — AR prose 4675→4000 chars (−14%); every string >110 chars shortened (legal drafts included, substance preserved). The ≥25% estimate was wrong: the dict was already lean from ISSUE-049/026 content passes; remaining strings are facts/chat-demo dialogues deliberately kept.
- [x] `bun run i18n:check` passes (1241/1241 keys, unchanged).
- [x] Browser: landing AR+EN renders new copy (hero sub, features sub, pricing note, FAQ verified); 0 console errors.
- [x] lint 0 · typecheck 0 · tests 149/149.

## Self-verification
```bash
bun run i18n:check && bun run lint && bun run typecheck
node -e "AR char count before/after" (paste numbers)
agent-browser: / (AR) + toggle EN — hero, features, pricing, FAQ render, no overflow
```


## Execution record (2026-11-07)

- Branch `content/issue-057-minimal-copy`. marketing.ts: 26 AR values + 26 EN
  mirrors shortened (heroSub, section subs, 6 feature descs, 4 how-steps,
  solutions appt desc, pricingNote, 4 FAQ answers, finalSub, footerTagline,
  trustNote, authDialogDesc, 2 legal drafts — every legal substance point kept:
  draft status, data kinds, purpose, isolation, no third-party marketing,
  suspension right, deferred clauses). ops.ts: checklistSub + heroDesc (AR+EN).
- Measured (bun TS-import walk, AR prose only): marketing 4675→4000 (−14%),
  ops 5536→5484 (−1%, already minimal). help.ts untouched (162 chars, minimal).
- Keys unchanged (parity script green); RTL-bidi comments and the ASCII-hyphen
  rules in chat-demo strings untouched (those strings kept verbatim on purpose).
- Verification: i18n:check OK · lint 0 · typecheck 0 · tests 149/149 ·
  browser EN+AR landing pass, 0 console errors.
