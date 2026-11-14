import { Code2, CreditCard, Plug, Rocket, ShieldCheck, Users, type LucideIcon } from "lucide-react";

/**
 * Help-center content — the single bilingual FAQ source (ISSUE-049).
 * Consumed by the in-app HelpView (src/components/app/help/help-view.tsx) and
 * the public /help route (src/app/help/page.tsx); the landing FAQ keeps its
 * curated marketing questions in dicts/marketing.ts (see sections/faq.tsx).
 *
 * Lives beside the i18n dicts, not inside them: t() resolves strings only
 * (arrays are impossible — ISSUE-046 item 1), while FAQ corpora are structured
 * data shared across the provider boundary (the /help server route has no
 * I18nProvider). Both surfaces render the SAME corpus; only surrounding chrome
 * differs per surface. AR + EN must stay structurally identical (same ids).
 *
 * Accuracy pins (keep truthful when editing):
 * - Agent wizard = 6 steps: business, purpose, knowledge, persona, preview,
 *   publish (agent-wizard.tsx STEPS).
 * - File upload: PDF / DOCX / TXT / MD up to 10 MB (server allowlist in
 *   /api/knowledge/upload — landed via ISSUE-048).
 * - Developer API contract: POST /api/v1/messages {publicId, message},
 *   scope messages:send, 30 req/min/IP (audit batch 23c9a07).
 */

export type HelpLang = "ar" | "en";
export type Bi = Record<HelpLang, string>;

export interface HelpFaq {
  id: string;
  q: Bi;
  a: Bi;
  /** Variant phrasings users type that must hit this article (ISSUE-026).
   *  Joined into the search haystack by both help surfaces. */
  syn?: Bi;
}

export interface HelpCategory {
  id: string;
  icon: LucideIcon;
  title: Bi;
  faqs: HelpFaq[];
}

export const HELP_CATEGORIES: HelpCategory[] = [
  {
    id: "start",
    icon: Rocket,
    title: { ar: "البدء والوكلاء", en: "Getting started & agents" },
    faqs: [
      {
        id: "create-agent",
        q: { ar: "كيف أنشئ أول وكيل؟", en: "How do I create my first agent?" },
        a: {
          ar: "«الوكلاء» ← «إنشاء وكيل»، أكمل معالج الإعداد من 6 خطوات (معلومات النشاط، الغرض، المعرفة، الشخصية والنبرة، المعاينة، النشر)، ثم اضغط «نشر» ليصبح متاحًا للزوار.",
          en: "Agents → Create agent: complete the 6-step wizard (business info, purpose, knowledge, persona & tone, preview, publish), then press Publish to go live.",
        },
        syn: { ar: "انشاء وكيل، اضافة وكيل جديد", en: "new agent, setup, build agent" },
      },
      {
        id: "add-knowledge",
        q: { ar: "كيف أضيف معرفة للوكيل؟", en: "How do I add knowledge to my agent?" },
        a: {
          ar: "صفحة الوكيل ← تبويب «المعرفة»: أضف نصًا أو رابط صفحة أو أسئلة وأجوبة، أو ارفع ملفًا (PDF / DOCX / TXT / MD حتى 10 ميجابايت). تُفهرس المحتويات تلقائيًا وتُستخدم في الردود.",
          en: "Agent → Knowledge tab: add text, a web URL, Q&A pairs, or a file (PDF / DOCX / TXT / MD up to 10 MB). Everything is indexed automatically and used in answers.",
        },
      },
      {
        id: "test-agent",
        q: { ar: "كيف أجرّب الوكيل قبل النشر؟", en: "How do I test my agent before publishing?" },
        a: {
          ar: "افتح تبويب «التجربة» في صفحة الوكيل، اكتب رسالة وشاهد الرد مباشرة كما سيراه الزائر، ثم عدّل المعرفة أو الشخصية وأعد التجربة فورًا.",
          en: "Open the Playground tab on the agent page, send a message and watch the reply stream exactly as a visitor sees it. Adjust knowledge or persona, then re-test instantly.",
        },
        syn: { ar: "تجربة الوكيل، الاختبار، المحاكاة", en: "test, playground, simulate, preview" },
      },
      {
        id: "pause-agent",
        q: { ar: "كيف أوقف وكيلًا مؤقتًا أو أعيده للعمل؟", en: "How do I pause or resume an agent?" },
        a: {
          ar: "«الوكلاء» ← قائمة الوكيل ← «إيقاف مؤقت»؛ يتوقف الرد على كل القنوات فورًا وتبقى محادثاته وإعداداته كما هي، و«استئناف» يعيده للعمل.",
          en: "Agents → the agent's menu → Pause: it stops answering on every channel instantly; conversations and settings stay intact. Resume puts it back to work.",
        },
        syn: { ar: "ايقاف مؤقت، استئناف الوكيل", en: "pause, resume, stop agent" },
      },
      {
        id: "agent-language",
        q: { ar: "بأي لغة يرد الوكيل على الزوار؟", en: "Which language does the agent reply in?" },
        a: {
          ar: "يكتشف لغة رسالة الزائر تلقائيًا ويرد بها — عربية أو إنجليزية. اضبط لغة الترحيب الافتراضية من إعدادات الشخصية في صفحة الوكيل.",
          en: "It auto-detects each visitor's message language — Arabic or English — and replies in it. Set the default greeting language in the agent's persona settings.",
        },
        syn: { ar: "اللغة، عربي، انجليزي، لغة الرد", en: "language, arabic, english, reply language" },
      },
      {
        id: "unknown-answer",
        q: { ar: "الوكيل لا يعرف إجابة سؤال — ماذا يفعل؟", en: "My agent doesn't know an answer — what happens?" },
        a: {
          ar: "يقول إنه لا يعرف ويعرض تحويل العميل لفريق بشري بدل اختلاق إجابة. أضف المعرفة الناقصة من تبويب «المعرفة» وتُطبَّق فورًا.",
          en: "It admits it doesn't know and offers a human handoff instead of guessing. Add the missing content in the Knowledge tab — it applies immediately.",
        },
      },
    ],
  },
  {
    id: "channels",
    icon: Plug,
    title: { ar: "القنوات والتكامل", en: "Channels & integrations" },
    faqs: [
      {
        id: "embed-widget",
        q: { ar: "كيف أثبّت ويدجت المحادثة على موقعي؟", en: "How do I embed the widget on my website?" },
        a: {
          ar: "«القنوات» ← «نسخ كود التضمين»، ثم الصقه قبل نهاية <body> في موقعك. خصّص اللون ورسالة الترحيب واسم الوكيل من إعدادات الوكيل.",
          en: "Channels → copy the embed snippet, then paste it before </body>. Customize color, welcome message, and agent name in the agent's settings.",
        },
        syn: { ar: "تثبيت المحادثة، كود التضمين، موقعي", en: "install, embed code, website, script" },
      },
      {
        id: "connect-whatsapp",
        q: { ar: "كيف أربط واتساب؟", en: "How do I connect WhatsApp?" },
        a: {
          ar: "«القنوات» ← واتساب: أدخل معرّف الهاتف ومعرّف WABA من Meta Cloud API، ثم أضف في Meta رابط الويب هوك https://نطاقك/api/webhooks/whatsapp ورمز التحقق الظاهر في صفحة القنوات.",
          en: "Channels → WhatsApp: enter your Phone Number ID and WABA ID from Meta Cloud API, then in Meta add the webhook URL https://your-domain/api/webhooks/whatsapp with the verify token from the Channels page.",
        },
        syn: { ar: "رقم واتساب، ربط واتساب", en: "whatsapp number, meta, cloud api" },
      },
      {
        id: "handoff-inbox",
        q: { ar: "كيف أستلم محادثة حولها العميل إلى موظف؟", en: "How do I handle a conversation a customer escalated?" },
        a: {
          ar: "تظهر المحادثة في «صندوق الوارد» معلّمة كمحوّلة. اضغط «تسليم لي» لترد كموظف مباشرة، أو «استئناف الذكاء» لإعادة الردود الآلية للوكيل.",
          en: "The conversation shows in the Inbox flagged as escalated. Press Take over to reply as staff, or Resume AI to hand it back to the agent.",
        },
        syn: { ar: "تحويل محادثة، تسليم، موظف دعم", en: "escalation, take over, human handoff" },
      },
    ],
  },
  {
    id: "team",
    icon: Users,
    title: { ar: "الفريق والصلاحيات", en: "Team & roles" },
    faqs: [
      {
        id: "invite-team",
        q: { ar: "كيف أدعو عضوًا جديدًا للفريق؟", en: "How do I invite a new teammate?" },
        a: {
          ar: "«الإعدادات ← الفريق» ← «دعوة عضو»: أدخل البريد الإلكتروني واختر الدور ثم أرسل. تصل الدعوة بالبريد وتنتهي صلاحيتها بعد 7 أيام.",
          en: "Settings → Team → Invite member: enter the email, pick a role, send. The invite arrives by email and expires after 7 days.",
        },
        syn: { ar: "اضافة موظف، دعوة عضو، الفريق", en: "invite, teammate, add member" },
      },
      {
        id: "roles",
        q: { ar: "ما صلاحيات كل دور في الفريق؟", en: "What can each team role do?" },
        a: {
          // F-11: org roles never collapse into one "admin" — platform staff
          // administration is a separate Wasil-team scope.
          ar: "مالك المساحة: كل الإعدادات والفواتير والفريق • مدير المساحة: الفريق والوكلاء دون الفواتير • مدير الوكلاء: الوكلاء والمعرفة وصندوق الوارد والمحادثات • موظف الدعم: صندوق الوارد والمحادثات فقط • المشاهد: قراءة فقط. هذه الأدوار تخص مساحتك فقط — إدارة منصة واصل صلاحية منفصلة لفريق واصل.",
          en: "Workspace owner: everything, including billing and team • Workspace admin: team and agents, without billing • Agent Manager: agents, knowledge, inbox, and conversations • Support Agent: inbox and conversations only • Viewer: read-only. These apply to your workspace — Wasil platform staff administration is separate.",
        },
      },
    ],
  },
  {
    id: "billing",
    icon: CreditCard,
    title: { ar: "الحساب والفواتير", en: "Account & billing" },
    faqs: [
      {
        id: "trial",
        q: { ar: "كيف يعمل الحساب التجريبي والترقية؟", en: "How does the trial and upgrading work?" },
        a: {
          ar: "كل حساب يبدأ بتجربة 14 يومًا (العداد أعلى اللوحة)، وبعدها فعّل خطة من «الاشتراك» (دفع آمن عبر Stripe). حصة الرسائل الشهرية ظاهرة في الشريط الجانبي.",
          en: "Every account starts with a 14-day trial (countdown at the top). Then pick a plan under Billing — secure Stripe checkout. Your monthly message quota shows in the sidebar.",
        },
        syn: { ar: "الترقية، الاشتراك، الخطط", en: "upgrade, subscribe, plans" },
      },
      {
        id: "quota-exceeded",
        q: { ar: "ماذا يحدث عند انتهاء حصة الرسائل؟", en: "What happens when I hit my message quota?" },
        a: {
          ar: "يتوقف الوكيل عن الرد على كل القنوات مع رسالة تدعو للترقية، ويستأنف فور تجديد الخطة. الحصة تتجدد أول كل شهر، ويظهر الاستهلاك في الشريط الجانبي.",
          en: "The agent stops answering on every channel with an upgrade prompt, and resumes the moment the plan is renewed. The quota resets on the 1st of each month; usage shows in the sidebar.",
        },
        syn: { ar: "الحصة، تجاوز الحد، انتهت الخطة", en: "quota, limit, exceeded, out of messages" },
      },
    ],
  },
  {
    id: "security",
    icon: ShieldCheck,
    title: { ar: "الأمان والخصوصية", en: "Security & privacy" },
    faqs: [
      {
        id: "data-safety",
        q: { ar: "بيانات عملائي آمنة؟ وهل يمكن حذفها؟", en: "Is my customers' data safe? Can I delete it?" },
        a: {
          ar: "نعم — بياناتك معزولة تمامًا وأسرار التكامل مشفّرة. يمكنك تصدير كل البيانات أو حذفها نهائيًا من «الإعدادات ← البيانات»، وتحديد مدة الاحتفاظ (90/180/365 يومًا) وفق نظام حماية البيانات الشخصية.",
          en: "Yes — your data is fully isolated and integration secrets are encrypted. Export or permanently delete everything under Settings → Data; retention is configurable (90/180/365 days) per PDPL.",
        },
        syn: { ar: "الخصوصية، حذف البيانات، حماية البيانات", en: "privacy, delete data, retention" },
      },
      {
        id: "two-fa",
        q: { ar: "كيف أفعّل التحقق بخطوتين لحسابي؟", en: "How do I enable two-factor authentication?" },
        a: {
          ar: "«الإعدادات ← الحساب» ← «التحقق بخطوتين»: امسح رمز QR بتطبيق المصادقة، وأدخل رمز التأكيد لتفعيلها. يُطلب الرمز عند كل تسجيل دخول جديد.",
          en: "Settings → Account → Two-factor: scan the QR with an authenticator app, then enter the confirmation code to switch it on. Every new sign-in will ask for a code.",
        },
        syn: { ar: "رمز التحقق، تفعيل 2fa", en: "2fa, verification code, authenticator" },
      },
    ],
  },
  {
    id: "dev",
    icon: Code2,
    title: { ar: "واجهة المطورين", en: "Developer API" },
    faqs: [
      {
        id: "rest-api",
        q: { ar: "كيف أرسل رسالة للوكيل عبر REST API؟", en: "How do I message an agent over the REST API?" },
        a: {
          ar: 'أنشئ مفتاح API من «الإعدادات ← التكاملات» ثم: POST /api/v1/messages مع الترويسة Authorization: Bearer wasil_… والمحتوى JSON {"publicId" (معرّف الوكيل العام), "message"}. الرد JSON يجمع الرد الكامل مع الاقتباسات. الحد 30 طلبًا/دقيقة لكل IP، وتُحتسب الرسائل من الحصة الشهرية.',
          en: 'Create an API key under Settings → Integrations, then POST /api/v1/messages with the header Authorization: Bearer wasil_… and a JSON body {"publicId" (the agent\'s public id), "message"}. The reply arrives as one JSON answer with citations. Rate limit: 30 requests/min per IP; messages count against your monthly quota.',
        },
      },
      {
        id: "webhooks",
        q: { ar: "ما أحداث الويب هوك المتاحة؟", en: "Which webhook events can I subscribe to?" },
        a: {
          ar: "lead.created و conversation.escalated و appointment.created — يُرسل كل حدث كـ POST موقّع HMAC-SHA256 في الترويسة x-wasil-signature بصيغة sha256=…، ويمكنك اختبار الاستقبال بزر «اختبار» في صفحة التكاملات.",
          en: "lead.created, conversation.escalated and appointment.created — each arrives as an HMAC-SHA256 signed POST in the x-wasil-signature header (sha256=…). Use the Test button on the Integrations page to verify your receiver.",
        },
      },
    ],
  },
];

/** All FAQs in corpus order — used by the flat /help route rendering. */
export function allHelpFaqs(): HelpFaq[] {
  return HELP_CATEGORIES.flatMap((c) => c.faqs);
}

/** Article id per onboarding step (API-derived keys — src/app/api/onboarding/route.ts),
 *  powering the contextual help links on the overview checklist (ISSUE-026). */
export const HELP_STEP_ARTICLE: Record<string, string> = {
  createAgent: "create-agent",
  addKnowledge: "add-knowledge",
  testAgent: "test-agent",
  publishWidget: "embed-widget",
  connectWhatsapp: "connect-whatsapp",
  inviteTeam: "invite-team",
};

export function helpFaqById(id: string): HelpFaq | undefined {
  return allHelpFaqs().find((f) => f.id === id);
}

/** Shared chrome strings used by both surfaces (route + in-app). */
export const HELP_TITLE: Bi = { ar: "مركز المساعدة", en: "Help Center" };
export const HELP_CONTACT: Bi = { ar: "لم تجد ما تبحث عنه؟", en: "Didn't find what you need?" };
export const SUPPORT_EMAIL = "support@wasil.ai";
