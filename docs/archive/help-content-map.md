# Help content map (ISSUE-026)

Every help-center article traced to a real user question with an in-repo
evidence source. Style: concise, AR-first, verb-first CTAs, 1–2 line answers
(commit 475f2ea); terminology محادثة / وكيل only — دردشة / بوت banned (D11,
ISSUE-022). Corpus: `src/lib/help-content.ts` (AR+EN pairs, same ids).

Evidence types used (honest sourcing):
- **onboarding** — the real-data-derived step sequence from
  `src/app/api/onboarding/route.ts` (createAgent → addKnowledge → testAgent →
  publishWidget → connectWhatsapp → inviteTeam). Steps are derived from org
  data, never fabricated, so they mark exactly where new workspaces act.
- **empty-state** — fresh demo org (D10 seed) empty states in
  agents/knowledge/channels views: the surfaces a new user hits first.
- **feature surface** — the product affordance the question is about
  (playground, pause/resume menu, inbox takeover buttons, 2FA setup, quota
  messages in `src/lib/server/usage.ts`, invite expiry in retention).
- **ISSUE-026 scope** — the issue's own topic list (agent creation, knowledge,
  WhatsApp connect, widget embed, quota/billing, team invites).

| Article id | Category | Question (AR) | Evidence | Contextual link from |
|---|---|---|---|---|
| create-agent | start | كيف أنشئ أول وكيل؟ | onboarding (step 1) + empty-state (agents) + ISSUE-026 scope | Onboarding step "createAgent"; agents empty state |
| add-knowledge | start | كيف أضيف معرفة للوكيل؟ | onboarding (step 2) + empty-state (knowledge) + ISSUE-026 scope | Onboarding step "addKnowledge"; knowledge empty state |
| test-agent | start | كيف أجرّب الوكيل قبل النشر؟ | onboarding (step 3 — testAgent) + feature surface (agent Playground tab «التجربة») | Onboarding step "testAgent" |
| pause-agent | start | كيف أوقف وكيلًا مؤقتًا أو أعيده للعمل؟ | feature surface (agents menu: pause/resume, PAUSED filter) | — (search + synonyms only) |
| agent-language | start | بأي لغة يرد الوكيل على الزوار؟ | feature surface (auto language detection detectLanguage) | — (search + synonyms only) |
| unknown-answer | start | الوكيل لا يعرف إجابة سؤال — ماذا يفعل؟ | feature surface (escalation flow) | — (pre-existing, ISSUE-049) |
| embed-widget | channels | كيف أثبّت ويدجت المحادثة على موقعي؟ | onboarding (step 4 — publishWidget) + empty-state (channels) + ISSUE-026 scope | Onboarding step "publishWidget"; channels empty state |
| connect-whatsapp | channels | كيف أربط واتساب؟ | onboarding (step 5) + ISSUE-026 scope | Onboarding step "connectWhatsapp" |
| handoff-inbox | channels | كيف أستلم محادثة حولها العميل إلى موظف؟ | feature surface (inbox «تسليم لي» / «استئناف الذكاء» actions) | — (search + synonyms only) |
| invite-team | team | كيف أدعو عضوًا جديدًا للفريق؟ | onboarding (step 6 — inviteTeam) + ISSUE-026 scope | Onboarding step "inviteTeam" |
| roles | team | ما صلاحيات كل دور في الفريق؟ | ISSUE-026 scope (team invites topic) + feature surface (F-11 role matrix) | — (pre-existing) |
| trial | billing | كيف يعمل الحساب التجريبي والترقية؟ | ISSUE-026 scope (quota/billing topic) | — (pre-existing) |
| quota-exceeded | billing | ماذا يحدث عند انتهاء حصة الرسائل؟ | feature surface (chatQuotaViolation messages + monthly reset, src/lib/server/usage.ts) | — (search + synonyms only) |
| data-safety | security | بيانات عملائي آمنة؟ وهل يمكن حذفها؟ | ISSUE-026 scope + feature surface (Settings → Data) | — (pre-existing) |
| two-fa | security | كيف أفعّل التحقق بخطوتين لحسابي؟ | feature surface (Settings two-factor setup/enable/disable) | — (search + synonyms only) |
| rest-api | dev | كيف أرسل رسالة للوكيل عبر REST API؟ | ISSUE-026 scope (dev surface) | — (pre-existing) |
| webhooks | dev | ما أحداث الويب هوك المتاحة؟ | ISSUE-026 scope (dev surface) | — (pre-existing) |

Search synonyms: each new/top article carries a `syn` pair (variant spellings
and short forms — e.g. "ايقاف مؤقت" without hamza, "playground", "2fa") joined
into the search haystack by both help surfaces. Verified per article in the
browser: target question AND one synonym variant hit the article.

New articles this issue: test-agent, pause-agent, agent-language, handoff-inbox,
invite-team, quota-exceeded, two-fa (7) → corpus grew 9 → 16.
