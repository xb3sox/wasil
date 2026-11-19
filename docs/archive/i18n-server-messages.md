# Server-side Arabic messages — inventory (ISSUE-022)

**Purpose:** evidence-based inventory of every hardcoded Arabic string literal in the backend
(`src/lib/server/`, `src/app/api/**/route.ts`, and server-only files outside those dirs).
Nothing is extracted by this document — it only classifies each site so a later extraction
pass (or a deliberate keep) can be planned.

**Decision context:** Wasil AI is Arabic-first (D11). Server messages (API errors, SSE frames,
notifications, agent summaries) reach end users inside an Arabic-primary UI. A full server-side
i18n framework is **N/A by product intent** — the client `t()` fallback (missing EN key → Arabic)
plus this inventory keep parity knowable end-to-end. Client dict parity is enforced separately by
`bun run i18n:check` (`scripts/i18n-check.ts`, CI `verify` job).

- **Date:** 2026-11-16
- **Commit pinned:** `ee9f82d` (work tree clean; doc reflects exactly this tree)
- **Honesty note:** line numbers below are pinned to `ee9f82d` and *will* drift. The previous
  revision of this doc (2026-11-07) cited `http.ts:198` and `chat-engine.ts:676` — both have since
  moved (now **202** and **449**), which is why every row carries a fresh file:line citation and a
  short excerpt. Verify against `rg` before editing any site.
- **Counting convention:** a "hit" is one *matching line* (`rg -c`); a line can contain several
  literals (e.g. an `ESCALATION_LABELS` pair). Comment-only matches are listed but excluded from
  the intentional/extract-candidate tallies.

## Classification rule (from ISSUE-022)

| Status | Meaning |
|---|---|
| **intentional** | Internal-only string: LLM prompt copy, NLP lexicon data, demo seed content, functional markers. Arabic-only by design; never routed through a dict. |
| **extract-candidate** | User-facing string (HTTP error body, SSE frame, notification shown to users, email, transcript/system message, export content). *Should be extracted eventually — do not extract now.* |
| *(comment)* | Arabic inside a code comment — not a runtime string; no action. |

---

## Summary

| Metric | Count |
|---|---|
| Backend files with ≥1 Arabic match | **90** (17 in `src/lib/server` + 71 `route.ts` in `src/app/api` + 2 server-only files outside) |
| Total matching lines (backend) | **499** |
| — of which comment-only | 13 |
| — runtime string lines | 486 |
| **intentional** (runtime) | **229** |
| **extract-candidate** (runtime) | **257** |

Largest single files: `demo.ts` 132 lines (seed content) · `rag.ts` 45 (lexical data) ·
`summary.ts` 30 (prompt copy) · `ai.ts` 19 (prompt copy) · `sentiment.ts` 11 (lexicon).

Zero-Arabic server files checked and confirmed clean: `src/middleware.ts`,
`src/instrumentation.ts`, `src/app/sitemap.ts`, `src/app/robots.ts`,
`src/lib/server/whatsapp-thread.ts`. No PDF generators or SMS template files exist under `src/`
(the only `pdf|sms` text match, `src/lib/server/crawler.ts`, contains no Arabic).

---

## 0. Known sites named in ISSUE-022 — verified at `ee9f82d`

| Issue said | Actual location | Evidence (excerpt) | Status |
|---|---|---|---|
| `http.ts` ~130, 500 message | **`src/lib/server/http.ts:202`** | `return jsonError(API_ERROR_CODES.INTERNAL, "حدث خطأ داخلي — حاول مجددًا", 500, { requestId }, requestId);` (in `handleApiError`) | extract-candidate |
| `guard.ts` ~75, org suspension | **`src/lib/server/guard.ts:75`** | `throw new HttpError(API_ERROR_CODES.FORBIDDEN, "هذه المساحة معلّقة من إدارة المنصة — تواصل مع الدعم", 403);` (in `requireAuth`) | extract-candidate |
| `chat-engine.ts` ~64-70, `ESCALATION_LABELS` | **`src/lib/server/chat-engine.ts:47-53`** (pairs at 48-52) | ``/** Localized labels for the escalation reason enum (inbox displays these). */ const ESCALATION_LABELS: Record<string, [string, string]> = { [ESCALATION_REASONS.CUSTOMER_REQUEST]: ["طلب العميل التحدث مع موظف", "Customer requested a human"], … }`` | extract-candidate (bilingual `[ar, en]` pairs) |
| `chat-engine.ts` ~675, notification title | **`src/lib/server/chat-engine.ts:449`** (file is 470 lines; 675 no longer exists) | `createNotifications(orgId, [{ type: "ESCALATION", title: "محادثة تحتاج تدخل فريق البشر", body: arLabel, … }]);` — sibling titles at **403** (`عميل محتمل جديد: …`) and **426** (`طلب موعد جديد: …`) | extract-candidate |

---

## 1. `src/lib/server` — guard / HTTP / quota layer (extract-candidate)

All of these become HTTP response bodies (or SSE frames) rendered by the dashboard UI via
`errorMessage()`. Trigger = error path. Audience = end user (org staff) via HTTP/SSE.

| Location | Literal (truncated) | Trigger | Audience | Status | Rationale |
|---|---|---|---|---|---|
| `src/lib/server/http.ts:202` | `حدث خطأ داخلي — حاول مجددًا` | Unhandled exception → `handleApiError` 500 body | End user | extract-candidate | Named in issue; generic 500 shown in UI |
| `src/lib/server/guard.ts:75` | `هذه المساحة معلّقة من إدارة المنصة — تو…` | Org `suspendedAt` set → 403 in `requireAuth` | End user | extract-candidate | Suspension gate copy |
| `src/lib/server/sse.ts:31` | `خطأ داخلي` | SSE stream crash → `error` frame | End user (SSE) | extract-candidate | Widget/inbox stream error frame |
| `src/lib/server/crypto.ts:103` | `تعذّر فك تشفير بيانات محفوظة` | Decrypt failure → 500 body | End user | extract-candidate | Stored-secret failure path |
| `src/lib/server/fetch-guard.ts:73,76,85` | `عنوان الويب هوك غير صالح` / `روابط الويب هوك يجب أن تستخدم HTTP…` / `…نطاق عام — العناوين الداخلية…` | Webhook URL validation → 400 | End user | extract-candidate | SSRF-guard validation copy |
| `src/lib/server/integrations.ts:38,42,49,63` | `مفتاح API مفقود أو غير صالح` / `…غير موجود أو ملغى` / `مفتاح API لا يملك صلاحية …` | API-key auth failures → 401/403 | End user | extract-candidate | Public-API auth copy |
| `src/lib/server/integrations.ts:56` | `هذه المساحة معلّقة من إدارة المنصة — تو…` | Suspended org on API-key path → 403 | End user | extract-candidate | Duplicate of `guard.ts:75` for key auth |
| `src/lib/server/integrations.ts:194` | `الويب هوك غير موجود` | Unknown webhook id → 404 | End user | extract-candidate | CRUD error |
| `src/lib/server/integrations.ts:199` | `هذا حدث اختباري من واصل AI` | "Send test" → webhook payload `message` | External system (customer endpoint) | extract-candidate | Machine-contract payload text |
| `src/lib/server/usage.ts:37` | `المساحة غير موجودة` | Unknown org → 404 | End user | extract-candidate | Quota-module guard |
| `src/lib/server/usage.ts:72` (`assertMessageQuota`) | `استهلاكت حد رسائل خطتك لهذا الشهر — قم…` | Monthly message quota exceeded → 429 | End user | extract-candidate | Plan gate copy |
| `src/lib/server/usage.ts:99,104,107,120` (`chatQuotaViolation`) | `هذه المساحة معلّقة…` / `انتهت الفترة التجريبية…` / `استهلاكت حد رسائل خطتك…` / `وصل هذا الوكيل حده الشهري…` | Engine-level gate → surfaced as SSE `QUOTA_EXCEEDED` / API 429 (`chat-engine.ts:95`) | End user | extract-candidate | Same copy family as above, engine-side |
| `src/lib/server/knowledge.ts:26,40` | `الوكيل غير موجود` / `خطتك تسمح بـ ${cap} مصدر معرفة…` | Missing agent / plan cap → 404/429 | End user | extract-candidate | Ingest quota copy |
| `src/lib/server/ingest.ts:74,75,79` | `لم نتمكن من استخراج نص قابل للقراءة…` / `حجم المحتوى يتجاوز الحد…` / `فشل المعالجة — أعد المحاولة…` | Ingest failure → persisted `KnowledgeSource.error` | End user (sources table) | extract-candidate | Persisted error shown in dashboard |
| `src/lib/server/agent-utils.ts:101-106` | `اسم الوكيل مطلوب` / `هدف الوكيل غير صالح` / `لغة الوكيل غير صالحة` / `النبرة غير صالحة` / `طول الرد غير صالح` / `درجة الإبداع غير صالحة` | Publish validation → surfaced by `agents/[id]/publish` 400 | End user | extract-candidate | Validation copy (joined at publish:74) |
| `src/lib/server/agent-utils.ts:125` | `مرحبًا! كيف أقدر أخدمك اليوم؟` | Widget config fallback `welcomeMessage` | End visitor | extract-candidate | Shown to website visitors |
| `src/lib/server/db.ts:34` | `انقطعت المعالجة بسبب إعادة تشغيل الخدمة —…` | Boot marks stranded `PROCESSING` rows `FAILED` | End user (knowledge table) | extract-candidate | Persisted recovery copy (FN-4) |
| `src/lib/server/summary.ts:154` | `المحادثة غير موجودة` | Unknown conversation → 404 | End user | extract-candidate | Summary/suggest-reply routes |
| `src/lib/server/summary.ts:186,268` | `تعذر إنشاء الملخص، حاول مجددًا` / `تعذر إنشاء الرد المقترح، حاول مجددًا` | Provider failure → 502 | End user | extract-candidate | AI failure copy |
| `src/lib/server/email.ts:36` | `Wasil AI — واصل AI` (footer) | Every email shell | Email recipient | extract-candidate | Brand footer (bilingual shell) |
| `src/lib/server/email.ts:47,51,55` | `تفعيل بريدك في واصل AI…` / `إعادة تعيين كلمة المرور…` / `دعوة للانضمام إلى…` | Verify / reset / invite emails | Email recipient | extract-candidate | `COPY` is already structured `{ar, en}` pairs — migration to dict is mechanical |

---

## 2. `src/lib/server/chat-engine.ts` — stream errors, persisted messages, notifications (extract-candidate)

Trigger = chat turn lifecycle. Audience: lines 76-335 → widget/playground visitor via SSE
`error` frames; 377-449 → dashboard (notifications bell, inbox transcript).

| Location | Literal (truncated) | Trigger | Audience | Status | Rationale |
|---|---|---|---|---|---|
| `chat-engine.ts:48-52` | `طلب العميل التحدث مع موظف` / `المعلومة غير متوفرة في قاعدة المعرفة` / `طلب خارج نطاق صلاحيات الوكيل` / `الإجراء يحتاج موافقة الفريق` / `تعذّر فهم الطلب بعد محاولات متكررة` | `ESCALATION_LABELS` pairs `[ar, en]`; inbox displays reason label | End user | extract-candidate | Already bilingual tuples; named in issue |
| `chat-engine.ts:76` | `الوكيل غير موجود` | Unknown agent → SSE `NOT_FOUND` | End visitor | extract-candidate | Stream error frame |
| `chat-engine.ts:85` | `الوكيل موقوف مؤقتًا حاليًا — جرّب لاحقًا…` / `هذا الوكيل مؤرشف.` | PAUSED/ARCHIVED agent → SSE `AGENT_PAUSED` | End visitor | extract-candidate | Stream error frame |
| `chat-engine.ts:206,335` | `المحادثة يديرها أحد موظفينا الآن.` | Human-handling gate → SSE `HUMAN_HANDLING` | End visitor | extract-candidate | Stream error frame (2 sites) |
| `chat-engine.ts:288` | `تعذر توليد الرد` | Provider event without message → persisted FAILED `SYSTEM` message | End user (transcript) | extract-candidate | Fallback transcript copy |
| `chat-engine.ts:295` | `رد فارغ من المزود — حاول مجددًا.` (EN variant inline) | Empty completion → SSE `AI_EMPTY` | End visitor | extract-candidate | Bilingual ternary inline |
| `chat-engine.ts:377,392` | `عميل محتمل` | Default contact/lead name when visitor gave none | End user (CRM rows) | extract-candidate | Persisted display data |
| `chat-engine.ts:403` | `عميل محتمل جديد: ${lead.name ?? "بدون اسم"}` | `[[LEAD]]` captured → notification `LEAD` | End user (bell) | extract-candidate | Notification title |
| `chat-engine.ts:426` | `طلب موعد جديد: ${appointment.service.slice(0, 60)}` | `[[APPT]]` captured → notification `APPOINTMENT` | End user (bell) | extract-candidate | Notification title |
| `chat-engine.ts:445` | `تم تحويل المحادثة لموظف — بانتظار انضمام أحد أعضاء الفريق` (EN variant inline) | Escalation → persisted `SYSTEM` transcript message | End user (inbox) | extract-candidate | ⚠ Coupled to `chat-session.ts:121` marker (see §6) |
| `chat-engine.ts:449` | `محادثة تحتاج تدخل فريق البشر` | Escalation → notification `ESCALATION` | End user (bell) | extract-candidate | Named in issue (was ~675) |

---

## 3. Public chat server data layer — `src/app/chat/[publicId]/chat-session.ts` (extract-candidate)

| Location | Literal (truncated) | Trigger | Audience | Status | Rationale |
|---|---|---|---|---|---|
| `chat-session.ts:16,20,24,28,32,36,40,44,48,52` | `عدد كبير من المحاولات…` / `وصل هذا الوكيل إلى حد رسائله…` / `هذا الوكيل متوقف مؤقتًا…` / `هذا الوكيل لم يعد متاحًا` / `أحد أعضاء فريقنا سيرد عليك هنا قريبًا` / `المحادثة غير متاحة الآن` / `الرسالة غير صالحة` / `تعذر توليد الرد الآن…` / `لم يتم توليد رد…` / `حدث خطأ غير متوقع…` | Public chat session fetch/post failures → `{ar, en}` pairs | End visitor | extract-candidate | Already bilingual objects |
| `chat-session.ts:121` | `["تم تحويل المحادثة", "transferred to the team"]` (`ESCALATION_MARKERS`) | Marker-matching against persisted `SYSTEM` messages | Internal (behavioral) | **intentional** | Functional contract — see §6 |

---

## 4. `src/lib/server` — LLM prompt layer (intentional)

Model-facing copy. Never rendered to a user; translating it would change agent behavior, not UI.

| Location | Literal (truncated) | Trigger | Audience | Status | Rationale |
|---|---|---|---|---|---|
| `ai.ts:34-37` (`TONE_AR`) | `بأسلوب مهني راقٍ ومهذب` / `بأسلوب ودود وقريب…` / `بأسلوب مختصر ومباشر…` / `بأسلوب سعودي محكيّ…` | System-prompt tone block | LLM | intentional | Prompt engineering copy |
| `ai.ts:42-44` (`lenInstruction`) | `إجابات مختصرة جدًا (جملة إلى جملتين).` … | System-prompt length block | LLM | intentional | Prompt copy (EN twin inline) |
| `ai.ts:89,93,96,100` | `أنت «${…}»، موظف ذكي يعمل لصالح…` / `## تعليمات صاحب العمل…` / `## نبذة عن النشاط التجاري` / `## الأسلوب…` | Arabic-branch system prompt | LLM | intentional | Arabic-first agent persona |
| `ai.ts:106` | `## قواعد صارمة (لا تُخالف أبدًا)…` | Safety rules block | LLM | intentional | Safety-critical wording — do not casually reword |
| `ai.ts:112,116,121` | `- تسجيل عميل محتمل…` / `- طلب موعد…` / `## إجراءات مصرّح بها…` (embeds `[[LEAD]]`/`[[APPT]]` grammar) | Authorized-actions block | LLM | intentional | Directive grammar taught here (§6) |
| `ai.ts:125` (ar) / `126` (en) | `## التحويل للبشر…` (embeds `[[ESCALATE…]]` grammar) | Human-handoff block | LLM | intentional | Directive grammar taught here (§6) |
| `ai.ts:132,138` | `## قاعدة المعرفة (بيانات مسترجعة…)` / `(لا توجد نتائج مطابقة)…` | Knowledge block / empty-KB block | LLM | intentional | Prompt-injection guard wording |
| `summary.ts:30-34` (`PARTICIPANT_LABELS`) | `الزائر` / `المساعد الذكي` / `الموظف` / `ملاحظة داخلية` / `النظام` | Transcript labels inside prompts | LLM | intentional | Labels feed the summarizer prompt |
| `summary.ts:125-130,135,137,139,140` | `أنت مساعد داخلي لفريق خدمة العملاء…` / `اكتب ملخصًا بالعربية من 3 إلى 5 جمل…` / `## سياق من قاعدة المعرفة…` / `## المطلوب…` | Handoff-summary prompt | LLM | intentional | Arabic summary is the product (inbox staff read Arabic) |
| `summary.ts:201,204,206-211,216,218,220,221` | `اكتب المسودة بالعربية فقط…` / `أنت تكتب مسودة رد واحدة…` / `## المطلوب…` | Suggested-reply prompt | LLM | intentional | Same as above |

**Exception:** `ai.ts:259` — `تعذّر توليد الرد الآن، يرجى المحاولة بعد قليل.` — is a user-facing
fallback returned with the reply payload (already a bilingual `lang` ternary) → **extract-candidate**.

---

## 5. NLP / lexical data (intentional) — the Arabic *is* the data

| Location | Literal (truncated) | Trigger | Audience | Status | Rationale |
|---|---|---|---|---|---|
| `sentiment.ts:30,31,38,39,40` | `شكرا`, `ممتاز`, `أحسنت`… / `سيء`, `لا يعمل`, `مشكلة`… | Positive/negative lexicons for visitor-satisfaction scoring | Internal model input | intentional | Lexicon entries must stay Arabic (hamza variants documented at 14-16, 27-28, 65 are comments) |
| `rag.ts:17` | `في`, `على`, `هل`, `ماذا`… (stopword list) | Query/index normalization | Internal | intentional | Arabic stopwords for retrieval |
| `rag.ts:26-30,42-45` | `/[أإآٱ]/g → "ا"`, `/^ال/`… | Hamma/ prefix folding regexes | Internal | intentional | Normalization rules are the algorithm |
| `rag.ts:60` | `lastIndexOf("۔")` | Sentence-boundary split (Arabic/Urdu full stop) | Internal | intentional | Parsing rule |
| `rag.ts:150-182` | `shipping: ["شحن", "توصيل"]`, `price: ["سعر"…`… | EN→AR keyword intent map for retrieval boosting | Internal | intentional | Lexical map is the feature |
| `src/app/api/analytics/overview/route.ts:14,15,16,18` | `من`, `في`, `ايش`, `وش`, `ليش`… | Top-questions stopwords (MSA + Gulf dialects, per comment at :11) | Internal | intentional | Lexical data |

---

## 6. Demo seed content — `src/lib/server/demo.ts` (intentional, 2 exceptions)

Synthetic Arabic content for the demo persona ("متجر الرياض للعطور") — Arabic by product intent;
regenerated seed data, not UI copy. 129 runtime lines: FAQ docs (21-54), org/user/agent names
(119-519), knowledge titles + seeded conversations (286-408, 526-530, 584-588), leads/appointments
fixtures (433-465). Excerpt evidence: `:250 greeting: "حياك الله في متجر الرياض للعطور!…"`,
`:324 ["VISITOR", "السلام عليكم، كم سعر عود الملوك؟"]`, `:515 name: "سالم — مساعد المتجر"`.

| Location | Literal (truncated) | Trigger | Audience | Status | Rationale |
|---|---|---|---|---|---|
| `demo.ts:550` | `خطتك تسمح بـ ${e.agents} وكلاء — قم بالترقية…` | Seed-into-existing-org plan cap → 429 body | End user | extract-candidate | Real HTTP error, not seed data |
| `demo.ts:553` | `تحتاج … مصادر معرفة متاحة إضافية…` | Knowledge-source cap → 429 body | End user | extract-candidate | Real HTTP error, not seed data |
| `demo.ts:296` / `knowledge/faq/route.ts:24` | `` `السؤال: ${q}\nالجواب: ${a}` `` | FAQ chunk storage format | Internal (data format) | **intentional** | Persistent chunk format shared by seeding and ingest — a contract, not copy |

---

## 7. `src/app/api/**/route.ts` — handler error bodies & persisted copy (extract-candidate)

Every row below is an HTTP error body (or noted exception) rendered by the dashboard/widget.
Audience = end user unless noted. Trigger = error/validation path. All extract-candidate.

### Widget (public, end-visitor-facing — highest priority)

| Location | Literal (truncated) | Trigger |
|---|---|---|
| `widget/[publicId]/message/route.ts:64,80,93,104` | `عدد كبير من الرسائل — انتظر قليلًا…` / `تم تجاوز الحد اليومي للرسائل من هذا الجهاز…` / `استهلاكت حد رسائل خطتك…` / `تم تجاوز الحد اليومي لرسائل هذه المساحة…` | Rate/quota 4xx bodies with CORS JSON |
| `widget/[publicId]/session/route.ts:55,106,115` | `عدد كبير من المحاولات…` / `تم تجاوز الحد اليومي لبدء المحادثات من هذا الجهاز…` / `…في هذه المساحة…` | Session rate-limit bodies |
| `widget/[publicId]/messages/route.ts:54` | `عدد كبير من الطلبات` | History rate-limit body |
| `widget/[publicId]/config/route.ts:46` | `عدد كبير من الطلبات` | Config rate-limit body (:79 is a comment) |
| `widget/[publicId]/rate/route.ts:46,75` | `عدد كبير من المحاولات…` / `لا يمكن تقييم هذا الرد` | Rating validation bodies |

### Conversations / inbox

| Location | Literal (truncated) | Trigger |
|---|---|---|
| `conversations/route.ts:34` | `معايير تصفية غير صالحة` | Filter zod failure 400 |
| `conversations/[id]/route.ts:21` | `المحادثة غير موجودة` | 404 |
| `conversations/[id]/messages/route.ts:14,47,92` | `المحادثة غير موجودة` / `عدد كبير من الرسائل…` / `المحادثة مغلقة — استئناف الردود…` | 404 / 429 / 409 |
| `conversations/[id]/assign/route.ts:14` | `المحادثة غير موجودة` | 404 |
| `conversations/[id]/resolve/route.ts:14` | `المحادثة غير موجودة` | 404 |
| `conversations/[id]/resume-ai/route.ts:14,24` | `المحادثة غير موجودة` / `استؤنفت الردود الآلية للوكيل الذكي` | 404; :24 persisted `SYSTEM` transcript message |
| `conversations/[id]/takeover/route.ts:17,35,40,49` | `المحادثة غير موجودة` / `المحادثة مغلقة أو استُلمت للتو…` / `انضم ${ctx.userName} من فريق خدمة العملاء…` / `${ctx.userName} استلم محادثة` + `تم إيقاف الردود الآلية…` | 404 / 409; :40 persisted transcript; :49 notification |
| `conversations/[id]/summary/route.ts:20,23` | `عدد كبير من الطلبات…` / `المحادثة غير موجودة` | 429 / 404 |
| `conversations/[id]/suggest-reply/route.ts:19,25,30` | `عدد كبير من الطلبات…` / `المحادثة غير موجودة` / `هذه المحادثة يديرها الذكاء حاليًا` | 429 / 404 / 409 |
| `conversations/[id]/rate/route.ts:27,37` | `المحادثة غير موجودة` / `لا يمكن تقييم هذا الرد` | 404 / 400 |
| `conversations/export/route.ts:44` | `عدد كبير من عمليات التصدير — حاول بعد ساعة` | Export rate-limit 429 |

### Leads

| Location | Literal (truncated) | Trigger |
|---|---|---|
| `leads/route.ts:79,94` | `المحادثة غير موجودة` / `عميل محتمل جديد: ${lead.name}` | 400; :94 notification title (mirrors `chat-engine.ts:403`) |
| `leads/[id]/route.ts:27,34,51` | `العميل المحتمل غير موجود` / `المستخدم غير موجود في هذه المساحة` | 404 / 400 |
| `leads/export/route.ts:43` | `عدد كبير من عمليات التصدير — حاول بعد ساعة` | 429 |

### Appointments

| Location | Literal (truncated) | Trigger |
|---|---|---|
| `appointments/route.ts:22` | `قيمة الحالة غير صالحة` | Status filter 400 |
| `appointments/[id]/route.ts:29,32,42,45,65,81` | `طلب الموعد غير موجود` / `لا يمكن تغيير حالة الطلب من "${…}" إلى "${…}"` / `يوجد موعد آخر لنفس الخدمة في نفس التاريخ والوقت…` / `تعذر تأكيد الموعد الآن بسبب تحديث متزامن…` | 404 / 400 / conflict / 409 |

### Agents

| Location | Literal (truncated) | Trigger |
|---|---|---|
| `agents/route.ts:51` | `خطتك تسمح بـ ${cap} وكلاء — قم بالترقية…` | Plan cap 429 |
| `agents/[id]/route.ts:34,46,84` | `الوكيل غير موجود` | 404 ×3 (GET/PATCH/DELETE) |
| `agents/[id]/publish/route.ts:39,74,104` | `الوكيل غير موجود` / `لا يمكن النشر: ${errors.join("، ")}` / `تعارض في نشر الوكيل — أعد المحاولة` | 404; :74 joins `agent-utils.ts:101-106` copy; 409 |
| `agents/[id]/pause/route.ts:15,17` | `الوكيل غير موجود` / `الوكيل ليس نشطًا` | 404 / 409 |
| `agents/[id]/resume/route.ts:15,17` | `الوكيل غير موجود` / `الوكيل غير موقوف` | 404 / 409 |
| `agents/[id]/archive/route.ts:15` · `agents/[id]/stats/route.ts:13` | `الوكيل غير موجود` | 404 |
| `agents/[id]/duplicate/route.ts:19,33,45,53,92` | `الوكيل غير موجود` / `خطتك تسمح بـ ${plan.agents} وكلاء…` / `نسخ مصادر المعرفة ستتجاوز حد خطتك…` / `${agent.name} (نسخة)` / `تعارض أثناء نسخ الوكيل…` | 404 / 429 / 429; :53 persisted copy-name suffix; 409 |
| `agents/[id]/retrain/route.ts:61,65,83` | `عدد كبير من العمليات…` / `الوكيل غير موجود` / `لا يوجد محتوى مخزن لإعادة المعالجة…` | 429 / 404; :83 persisted `FAILED` error |
| `agents/[id]/playground/route.ts:22,24` | `الوكيل غير موجود` / `عدد كبير من الرسائل…` | 404 / 429 |

### Auth / team / org / platform

| Location | Literal (truncated) | Trigger |
|---|---|---|
| `auth/login/route.ts:34,42,48,52,60,63` | `عدد كبير من المحاولات…` / `بيانات الدخول غير صحيحة` / `أدخل رمز التحقق الثنائي` / `رمز التحقق غير صحيح` | 429 / 401 / 2FA gate |
| `auth/register/route.ts:28,33,48,96,140,141` | `عدد كبير من المحاولات…` / `هذا البريد مستخدم مسبقًا` / `انتهت صلاحية الدعوة…` / `تعذر إنشاء المساحة…` / `تعذر إنشاء الحساب…` | 429 / 409 / 400 |
| `auth/2fa/route.ts:40,48,54,55,60,64,75` | `عدد كبير من المحاولات…` / `التحقق الثنائي مُفعّل مسبقًا` / `أكمل بيانات الإعداد أولًا` / `الرمز غير صحيح…` / `كلمة المرور الحالية غير صحيحة` | 2FA setup/verify paths |
| `auth/password/route.ts:26,33` | `عدد كبير من المحاولات…` / `كلمة المرور الحالية غير صحيحة` | 429 / 401 |
| `auth/forgot-password/route.ts:24,33` · `auth/reset-password/route.ts:29,39,51` | `عدد كبير من المحاولات…` / `رابط إعادة التعيين غير صالح أو منتهي الصلاحية…` | 429 / 400 |
| `auth/sessions/route.ts:55` · `auth/sessions/[id]/route.ts:23,28` | `عدد كبير من المحاولات…` / `الجلسة غير موجودة` | 429 / 404 |
| `auth/resend-verification/route.ts:21` | `عدد كبير من المحاولات — انتظر ساعة…` | 429 |
| `auth/demo-login/route.ts:31,35,48,51` | `غير موجود` / `عدد كبير من المحاولات…` / `دور تجريبي غير معروف` / `تعذر تجهيز بيئة العرض التجريبي…` | 404 / 429 / 400 / 500 |
| `team/invite/route.ts:44,53,58` | `عدد كبير من الدعوات…` / `هذا العضو موجود بالفريق` / `وصلت حد أعضاء خطتك…` | 429 / 409 / 429 |
| `team/[id]/route.ts:14,16,17,24` | `العضو غير موجود` / `لا يمكن إزالة المالك` / `لا يمكنك إزالة نفسك` / `إزالة المديرين متاحة لمالك المساحة فقط` | 404 / 403 |
| `team/role/route.ts:34,37,43,49` | `العضو غير موجود` / `لا يمكن تغيير دور مالك المساحة` / `لا يمكنك تغيير دورك الخاص…` / `تعديل أدوار المديرين متاح لمالك المساحة فقط` | 404 / 403 |
| `team/transfer-ownership/route.ts:33,39,42,45,53,66` | `عدد كبير من المحاولات…` / `العضو غير موجود` / `لا يمكن نقل الملكية لنفسك` / `هذا العضو مالك بالفعل` / `فقط مالك المساحة يمكنه نقل الملكية` / `تم نقل الملكية للتو…` | 429 / 404 / 400 / 403 / 409 |
| `team/revoke/route.ts:16` | `الدعوة غير موجودة` | 404 |
| `org/route.ts:32,44` | `وصلت للحد الأقصى من مساحات العمل — 5` / `تعذر إنشاء مساحة العمل…` | 403 / 409 |
| `org/switch/route.ts:19` | `ليست عضوية لديك` | 403 |
| `org/settings/route.ts:38` | `المساحة غير موجودة` | 404 |
| `platform/org/route.ts:27,31,46,54` | `المساحة غير موجودة` / `خطة غير معروفة` / `لا يمكن تعليق المساحة التجريبية` / `لا يمكن تعليق مساحة تنتمي إليها` | Platform-console validations |
| `api-keys/route.ts:47` · `api-keys/[id]/route.ts:17` | `وصلت الحد الأقصى لعدد المفاتيح` / `المفتاح غير موجود` | 429 / 404 |

### Billing / knowledge / channels / webhooks / data

| Location | Literal (truncated) | Trigger |
|---|---|---|
| `billing/subscribe/route.ts:37,53,60` | `الدفع المباشر غير مفعّل لهذه الخطة…` / `تعذر فتح صفحة الدفع…` / `الدفع المباشر غير مفعّل بعد…` | 400 / 502 / 503 |
| `billing/webhook/route.ts:58` | `الفواتير المباشرة غير مهيأة — أضف STRIPE_SECRET_KEY…` | 503 operator-facing config error |
| `knowledge/route.ts:22` | `معامل بحث غير صالح` | 400 |
| `knowledge/text/route.ts:19` · `knowledge/faq/route.ts:19` | `عدد كبير من عمليات الإضافة…` | 429 |
| `knowledge/faq/route.ts:24` | `` `السؤال: ${data.question}\nالجواب: ${data.answer}` `` | FAQ chunk format — **intentional** (contract, §6) |
| `knowledge/url/route.ts:18-23,31,44,48` | `الرابط غير صالح…` / `لا يمكن جلب صفحات من شبكات داخلية…` / `انتهت مهلة جلب الصفحة…` / `هذا الرابط لا يعيد صفحة HTML…` / `حجم الصفحة كبير جدًا` / `تعذر الوصول للصفحة…` / `لم نتمكن من استخراج نص كافٍ…` | URL ingest error map + 429/400 |
| `knowledge/[id]/reprocess/route.ts:12-19,28,31,43,69` | Same `URL_ERRORS` map + `TOO_MANY_REDIRECTS` / `DNS_FAILED` + `المصدر غير موجود` / `لا يوجد محتوى مخزن…` | Reprocess error paths |
| `knowledge/[id]/route.ts:18,36` | `المصدر غير موجود` | 404 |
| `channels/whatsapp/route.ts:13` | `رقم واتساب غير صالح — مثال: +9665xxxxxxxx` (zod) | Connect validation 400 |
| `channels/whatsapp/simulate/route.ts:13,30,35,39,50,73,109` | `رقم غير صالح` (zod) / `عدد كبير من المحاولات…` / `اربط قناة واتساب أولًا` / `قناة واتساب غير متصلة…` / `الوكيل المحدد غير موجود أو غير نشط` / `لا يوجد وكيل نشط لاستقبال الرسالة` / `تعذر إنشاء جهة الاتصال…` / `تعذرت معالجة الرسالة` | Simulator error paths (staff-facing test tool) |
| `channels/[id]/disconnect/route.ts:13` | `القناة غير موجودة` | 404 |
| `webhooks/route.ts:60` · `webhooks/[id]/route.ts:31,60` | `وصلت الحد الأقصى لعدد الويب هوكس` / `الويب هوك غير موجود` | 429 / 404 |
| `webhooks/whatsapp/route.ts:117` | `قناة واتساب غير مهيأة — أضف WHATSAPP_APP_SECRET` | 503 operator-facing config error |
| `data/delete-all/route.ts:25,27,36` | `المساحة غير موجودة` / `اسم التأكيد غير مطابق لاسم المساحة` / `كلمة المرور غير صحيحة` | Destructive-action guards |
| `data/export/route.ts:15,93` | `عدد كبير من عمليات التصدير…` (429) / `بيانات مساحة عملك كاملة بصيغة JSON — أُنشئت بطلب من صاحب البيانات (سجل تدقيق).` | :93 audit note embedded in the GDPR-style JSON export (data-subject-facing) |
| `demo/seed/route.ts:13` · `v1/messages/route.ts:46,51,53,65,94,111` | `غير موجود` / `عدد كبير من الطلبات…` / `الوكيل غير موجود` / `الوكيل غير مفعّل حاليًا…` / `استهلاكت حد رسائل خطتك…` / `تعذر توليد الرد` / `لم يصل رد من النموذج` | Public v1 API error bodies (external integrators) |
| `analytics/overview/route.ts:52,57` | `نطاق تاريخ غير صالح` / `النطاق المخصص يتجاوز 366 يومًا` | 400 (:11 comment; 14-18 stopwords → §5) |

---

## Untouched functional contracts — `[[LEAD]]` `[[APPT]]` `[[ESCALATE]]`

These are **not i18n strings**. They are the agent→engine directive grammar: the LLM is taught to
emit them (`ai.ts`), the scrubber removes them from visitor-visible text (`directives.ts`), and the
engine parses them into leads/appointments/escalations (`chat-engine.ts`). They are **never
reworded, translated, transliterated, or routed through dicts**.

| Site (current at `ee9f82d`) | Role |
|---|---|
| `src/lib/server/directives.ts:3` — `export const DIRECTIVE_TOKEN_RE = /^\[\[(LEAD\|APPT\|ESCALATE(?::[A-Z_]+)?)\]\]$/;` | Token grammar — single source of truth |
| `src/lib/server/directives.ts:18-76` — `createDirectiveScrubber()` (token tests at :49, :69) | Strips directive lines from stream + persisted text |
| `src/lib/server/chat-engine.ts:11,232,299` | Scrubber wiring into the stream loop |
| `src/lib/server/chat-engine.ts:310-312` (comment), `:369` (comment) | Anti-fabrication + one-lead-per-conversation invariants |
| `src/lib/server/chat-engine.ts:377,392,403` | `[[LEAD]]` → contact/lead row + notification |
| `src/lib/server/chat-engine.ts:426` | `[[APPT]]` → appointment row + notification |
| `src/lib/server/chat-engine.ts:445,449` | `[[ESCALATE(:REASON)]]` → SYSTEM message + notification |
| `src/lib/server/ai.ts:121` (ar+en) | Teaches `[[LEAD]]` / `[[APPT]]` grammar to the model |
| `src/lib/server/ai.ts:125,126` (ar+en) | Teaches `[[ESCALATE]]` + `[[ESCALATE:REASON]]` grammar |

**Related coupling (behavioral, not directive tokens):** `src/app/chat/[publicId]/chat-session.ts:121`
`ESCALATION_MARKERS = ["تم تحويل المحادثة", "transferred to the team"]` string-matches the persisted
SYSTEM text produced at `chat-engine.ts:445`. Translating one side without the other silently breaks
escalation detection on the public chat page. Treat the pair as a contract.

---

## Adjacent findings — outside the backend scope of this doc (not counted in the summary)

- **Server-rendered UI (RSC)** — belongs to the frontend i18n effort, not server messages:
  `src/app/layout.tsx` (3), `src/app/not-found.tsx` (5), `src/app/help/page.tsx` (11),
  `src/app/login/page.tsx` (2), `src/app/chat/[publicId]/page.tsx` (2),
  `src/app/legal/terms/page.tsx` (1), `src/app/legal/privacy/page.tsx` (1).
- **Client components** (`"use client"`): `src/app/error.tsx` (6), `src/app/global-error.tsx` (6),
  `src/app/chat/[publicId]/chat-client.tsx` (1).
- **Shared bilingual libs** (structured `{ar, en}` or `lang` ternaries — effectively already i18n-shaped):
  `src/lib/plans.ts` (28), `src/lib/help-content.ts` (54), `src/lib/agent-templates.ts` (20),
  `src/lib/format.ts` (8), `src/lib/api.ts` (11), `src/lib/store.ts` (1), `src/lib/types.ts` (1, comment).
- **i18n dicts** (`src/lib/i18n/dicts/*`) — Arabic there is the dictionary itself; expected.
- **Scripts**: `scripts/i18n-check.ts:71` (`BANNED = ["دردشة", "بوت"]` — linter config, intentional);
  `scripts/load-validate.sh:44` (Arabic smoke-test prompts — test fixture, intentional).

---

## Method (reproducible)

Swept at commit `ee9f82d` with ripgrep (Arabic block U+0600–U+06FF):

```sh
# 1) Server library
rg -n "[\x{0600}-\x{06FF}]" src/lib/server/                       # 293 lines / 17 files
rg -c "[\x{0600}-\x{06FF}]" src/lib/server/                       # per-file counts

# 2) API route handlers
rg -n "[\x{0600}-\x{06FF}]" src/app/api --glob '**/route.ts'      # 194 lines / 71 files
rg -c "[\x{0600}-\x{06FF}]" src/app/api --glob '**/route.ts'

# 3) Other server-only files
rg -n "[\x{0600}-\x{06FF}]" src/middleware.ts src/instrumentation.ts src/app/sitemap.ts src/app/robots.ts  # 0
rg -n "[\x{0600}-\x{06FF}]" src/lib --glob '!src/lib/server/**' --glob '!src/lib/i18n/**'                  # adjacency: shared/RSC libs
rg -n "[\x{0600}-\x{06FF}]" "src/app/chat/[publicId]/chat-session.ts"                                       # 11 lines (server data layer)
rg -n "[\x{0600}-\x{06FF}]" src/app --glob '!src/app/api/**' -c                                             # adjacency: RSC pages

# 4) Directive contracts
rg -n "\[\[(LEAD|APPT|ESCALATE)" src/lib/server/
rg -n "LEAD|APPT|ESCALATE" src/lib/server/directives.ts

# 5) Templates / generators
rg -il "sms|pdf" src/lib/server src/app/api    # no Arabic-bearing SMS/PDF files exist
```

Classification pass: each hit was read in context (grep with `-n` + targeted file reads) and tagged
by *where the string surfaces* (HTTP body / SSE frame / notification / persisted row / email →
extract-candidate; prompt, lexicon, seed data, marker → intentional). Counts are matching lines.
