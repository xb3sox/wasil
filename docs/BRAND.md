# Wasil — Brand guide

**Status:** v2 (replaces the provisional guide from the earlier working name)

Wasil (واصل) builds AI agents that answer customers on a business's website
and WhatsApp, Arabic first. This guide covers identity, voice and the visual
basics. Exact tokens, contrast numbers and component rules live in
[DESIGN.md](./DESIGN.md).

## 1. Identity

- **Name:** Wasil. Arabic: واصل.
- **Mark:** `packages/ui/shared/src/assets/svg/logo.svg` and `logo-text.svg`.
  Do not alter, recolour or mirror the mark.
- **Category:** customer AI agents for websites and WhatsApp.
- **Audience:** businesses in Arabic-speaking markets, with English as the
  second language.

## 2. Principles

1. **Clarity:** plain language, visible sources, predictable controls.
2. **Control:** the business decides what the agent knows, how it acts and
   when a human takes over.
3. **Resolution:** every feature helps answer the customer correctly.
4. **Trust:** say "I could not verify that" before inventing an answer.
5. **Learning:** unanswered questions feed back into the knowledge.

## 3. Voice

- Direct, calm, reassuring. Quiet competence.
- Confident but never absolute.
- Clear over clever. Arabic copy is written in Arabic, not translated word by
  word from English.

| Say                                                   | Do not say                              |
| ----------------------------------------------------- | --------------------------------------- |
| "Connect a knowledge source"                          | "Magic auto-learning"                   |
| "Test your agent before you publish"                  | "Revolutionary autonomous intelligence" |
| "I could not verify that from the available sources." | "Guaranteed 100% accurate AI"           |
| "A team member will continue this conversation."      | "Seamless full autonomy"                |

## 4. Look and feel

Calm, precise, warm, and sure of itself. Warm paper and charcoal-navy ink
with one indigo-ink accent; saffron only as the highlight inside the night
band. Product evidence over decoration. (Brand B, owner decision
2026-12-01, #60.)

| Role                            | Light                                                | Dark                     |
| ------------------------------- | ---------------------------------------------------- | ------------------------ |
| Paper (background)              | `oklch(0.984 0.004 95)`                              | `oklch(0.185 0.016 250)` |
| Ink (foreground)                | `oklch(0.235 0.022 252)`                             | `oklch(0.94 0.006 100)`  |
| Indigo ink (primary)            | `oklch(0.45 0.12 268)`                               | `oklch(0.74 0.11 268)`   |
| Saffron (night highlight)       | `oklch(0.82 0.13 80)` on the night band, both themes |                          |
| Success / warning / destructive | green / amber / red at AA                            | lifted for dark          |
| Info (citations)                | sky `oklch(0.52 0.12 240)`                           | `oklch(0.74 0.11 235)`   |
| AI surface                      | indigo tint `oklch(0.96 0.018 268)`                  | `oklch(0.26 0.04 268)`   |

Every listed text pair meets WCAG AA (4.5:1). The indigo button is 7.26:1
in light and 8.07:1 in dark. DESIGN.md has the full table.

- **Type:** Readex Pro for display headings (Arabic and Latin), IBM Plex
  Sans Arabic (Arabic and UI), Inter (Latin), IBM Plex Mono (IDs, code).
  Arabic line-height 1.75 for text, 1.3 for display. Never letter-space
  Arabic.
- **Headlines:** two-tone. The lead clause in ink, the continuation in the
  highlight colour. No eyebrow labels above headings.
- **Shape:** 8 px base radius. Pills only for chips and badges.
- **Elevation:** flat and border-led: a hairline under cards, one soft drop
  for popovers and the widget.
- **Colour stages (marketing):** saturated indigo or saffron panels with a
  fine eight-point lattice and grain, only behind product scenes. Page
  chrome stays neutral; the accent never leaks into body text.
- **Motion:** short (120 / 200 / 280 ms), one ease-out curve, one rise
  distance. Streaming chat text is the signature motion. Marketing scenes
  play once in view; no count-up numbers, nothing loops past 5 s.
- **Imagery:** real product UI with Arabic sample data, labelled as an
  example. No stock photos, 3D blobs or gradients as content. Small line
  glyphs in ink for empty states.
- **Icons:** lucide, 1.5 px stroke, 16 or 20 px. Directional icons mirror in
  RTL.
- **Mark:** the logo and app icons use the brand B indigo palette.

## 5. States

Every interactive component and page handles: default, hover, focus (solid
2 px indigo outline, 2 px offset), active, disabled, loading or skeleton, empty
(with a next step), success, error, validation error (inline), permission
denied, session expired, offline, retry, partial failure.

## 6. Glossary

One canonical term per concept, in product, help, emails and marketing.
Merged from the old wasil `GLOSSARY.md` and the PRD terms (PRD §3). Source:
audit finding MKT-09 (`docs/audit/05-copy-marketing.md` §3.4).

| EN                          | AR (canonical)       | Rule                                                                    |
| --------------------------- | -------------------- | ----------------------------------------------------------------------- |
| Wasil                       | واصل                 | Brand name. Never write it another way.                                 |
| workspace                   | مساحة العمل          | The tenant (code: `organization`). Never منظمة or مؤسسة.                |
| agent                       | وكيل                 | Never بوت in product. SEO pages may use بوت / شات بوت in titles and H2. |
| AI employee (metaphor)      | موظف ذكي             | Marketing headline only, once. Every later noun is وكيل.                |
| knowledge                   | المعرفة              | The collection of a workspace's sources.                                |
| source                      | مصدر                 | A file, link, text or Q&A pair. Long form: مصدر معرفة.                  |
| Q&A pair                    | سؤال وجواب           |                                                                         |
| playground                  | ساحة التجربة         | Add "(Playground)" once in help articles.                               |
| release                     | إصدار                | A frozen version of the agent.                                          |
| publish                     | نشر                  | Button: انشر.                                                           |
| conversation                | محادثة               | Never دردشة.                                                            |
| visitor / customer          | زائر / عميل          | The person chatting. Use عميل in sentences.                             |
| contact                     | جهة اتصال            | The stored customer profile.                                            |
| inbox                       | صندوق الوارد         | The shared team inbox.                                                  |
| handoff / escalation        | تسليم لموظف          | User-facing word is تسليم for both. Pending state: بانتظار موظف.        |
| take over / give back       | تولّي / إعادة للوكيل |                                                                         |
| lead                        | عميل محتمل           | Plural: عملاء محتملون (عملاء محتملين as object or after a preposition). |
| lead capture                | جمع بيانات العملاء   |                                                                         |
| appointment                 | موعد                 | A request is طلب موعد.                                                  |
| channel                     | قناة                 | The website widget is ويدجت الموقع.                                     |
| widget                      | ويدجت                | Define once in onboarding as أيقونة المحادثة على موقعك.                 |
| action (tool)               | إجراء                | A controlled external operation.                                        |
| citation                    | المصدر               | Show as "المصدر". IDs in mono.                                          |
| unanswered question         | سؤال بلا إجابة       | The unresolved queue.                                                   |
| feedback                    | تقييم                | Thumbs up or down on a reply.                                           |
| insight                     | ملاحظة               | رؤى only in analytics headings.                                         |
| instructions                | التعليمات            | The agent's configured behaviour.                                       |
| automatic replies           | الرد الآلي           | Never "الذكاء متوقف". Paused state: الرد الآلي متوقف.                   |
| plan / quota                | الخطة / الحد         |                                                                         |
| member / teammate           | عضو / زميل           |                                                                         |
| template message (WhatsApp) | قالب رسالة           |                                                                         |
| business                    | النشاط التجاري       | Never شركة.                                                             |
| audit log                   | سجل التدقيق          |                                                                         |
| no code                     | بدون برمجة           | Everywhere. Never بدون كود.                                             |

## 7. Microcopy

### 7.1 Rules

1. Say what happened, then what to do. Never blame the user. No "عفوًا" or
   "Oops".
2. Buttons are verb + object, sentence case in English, at most 3 words in
   Arabic ("أضف مصدرًا", "Add a source"). One verb per action everywhere:
   أضف for sources, ارفع only for files.
3. Destructive actions name the thing and the consequence. The button
   repeats the verb ("احذف الوكيل"), never "نعم" or "OK".
4. Empty state: one sentence of value and one primary action.
5. Errors: cause, then fix, then a retry button, plus a short code in mono
   for support. Never show provider names or stack text.
6. Status words are fixed: مسودة / منشور / متوقف (draft / published /
   paused).
7. AI disclosure is mandatory: the widget shows a "وكيل ذكي" chip and a
   handoff says "المحادثة الآن مع [الاسم]".
8. No exclamation marks, except one success message per flow. At most one
   em dash per paragraph.
9. Every new English string ships with its Arabic string in the same PR.

### 7.2 Numerals

- Latin digits (0-9) in both languages. Format with the `nu-latn`
  extension (for example `ar-SA-u-nu-latn-ca-gregory`) and Gregorian dates.
- Ranges use an ASCII hyphen: "3-10".
- Arabic currency goes after the amount ("449 ر.س"); English goes before
  ("SAR 449").
- Wrap phone numbers, URLs, emails and IDs in `dir="ltr"`.
- No count-up animated numbers.

### 7.3 Plurals

- Never build a plural by joining strings. Use i18next plural keys.
- Arabic needs all six forms: `_zero`, `_one`, `_two`, `_few` (3-10),
  `_many` (11-99), `_other`. English needs `_one` and `_other`.

| Key      | AR                | EN                      |
| -------- | ----------------- | ----------------------- |
| `_zero`  | لا توجد محادثات   | (EN uses `_other`)      |
| `_one`   | محادثة واحدة      | 1 conversation          |
| `_two`   | محادثتان          | (EN uses `_other`)      |
| `_few`   | {{count}} محادثات | (EN uses `_other`)      |
| `_many`  | {{count}} محادثة  | (EN uses `_other`)      |
| `_other` | {{count}} محادثة  | {{count}} conversations |

### 7.4 Gender

- Prefer noun phrases, which carry no gender: "اكتمل الإعداد", "إضافة
  مصدر". Where a verb is needed, use the masculine imperative as the
  generic form ("أضف مصدرًا"), as Saudi B2B copy does.
- Never put a gendered verb next to a person's name. Write "المحادثة الآن
  مع [الاسم]", not "[الاسم] تولّى المحادثة".
- No gendered praise or greetings: not "أحسنت", not "أهلًا بك". Write
  "اكتمل الإعداد. وكيلك جاهز."
- The agent speaks in the first person without gendered adjectives: "لم
  أجد هذا في المعلومات المتاحة."

### 7.5 Banned buzzwords

Never in product, marketing, help or email copy, in either language. The
"Do not say" column in §3 still applies.

| EN                                  | AR                          |
| ----------------------------------- | --------------------------- |
| magic, magical, auto-learning magic | سحري                        |
| revolutionary                       | ثوري                        |
| 100% accurate, guaranteed accuracy  | دقة 100%، مضمون             |
| never invents, never wrong          | لا يخطئ أبدًا، لا يخترع     |
| seamless, full autonomy             | سلس تمامًا، استقلالية كاملة |
| full isolation (unless verified)    | عزل كامل                    |
| native Arabic AI                    | ذكاء عربي أصلي              |
| results (as an empty promise)       | نتائج                       |

### 7.6 Examples

| Type               | AR                                                                               | EN                                                                                                                    |
| ------------------ | -------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Empty: sources     | لا مصادر بعد. أضف رابط موقعك أو ملفًا ليبدأ الوكيل بالإجابة منه. [أضف مصدرًا]    | No sources yet. Add your website link or a file so the agent can answer from it. [Add a source]                       |
| Empty: inbox       | لا محادثات تنتظرك. ستظهر هنا عندما يطلب عميل التحدث لموظف.                       | Nothing waiting for you. Conversations appear here when a customer asks for a person.                                 |
| Error: generic     | تعذّر الحفظ. تحقق من اتصالك وحاول مجددًا. [إعادة المحاولة]                       | Couldn't save. Check your connection and try again. [Retry]                                                           |
| Error: quota       | وصلت إلى حد الرسائل لهذا الشهر. الرد الآلي متوقف؛ رقِّ خطتك لاستئنافه. [ترقية]   | You've reached this month's message limit. Automatic replies are paused; upgrade to resume. [Upgrade]                 |
| Validation         | أدخل بريدًا صحيحًا مثل name@company.com                                          | Enter a valid email, like name@company.com                                                                            |
| Agent can't answer | لم أجد هذا في المعلومات المتاحة. سأحوّلك إلى أحد الموظفين.                       | I couldn't find that in the available information. I'll connect you with a team member.                               |
| Handoff banner     | المحادثة الآن مع [الاسم]. الرد الآلي متوقف. [أعد التحكم للوكيل]                  | [Name] took over. Automatic replies are paused. [Give back to agent]                                                  |
| Destructive        | حذف الوكيل «متجر الريف»؟ ستُحذف محادثاته ومصادره ولا يمكن التراجع. [احذف الوكيل] | Delete the agent "Al Reef Store"? Its conversations and sources will be deleted. This can't be undone. [Delete agent] |
| Success            | تم النشر. وكيلك يرد الآن على موقعك.                                              | Published. Your agent is now live on your site.                                                                       |
