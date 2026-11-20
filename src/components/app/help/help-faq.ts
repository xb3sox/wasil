/**
 * Single source of truth for Help-Center FAQ content (ISSUE-060 / DS-22):
 * the in-app help-view and the public /help route both render THIS data, so
 * they can never drift again (the route used to carry its own diverging copy,
 * and help-view carried a stale file-upload claim after ARCH-01 removed the
 * affordance). Icons are view-level concern — the route renders JS-free.
 */

export type HelpFaq = { q: string; a: string };
export type HelpCategory = { id: string; title: string; faqs: HelpFaq[] };

export const HELP_CATEGORIES: Record<"ar" | "en", HelpCategory[]> = {
  ar: [
    {
      id: "start",
      title: "البدء والوكلاء",
      faqs: [
        {
          q: "كيف أنشئ أول وكيل؟",
          a: "«الوكلاء» ← «إنشاء وكيل»، أكمل معالج الإعداد من 6 خطوات (معلومات النشاط، الغرض، المعرفة، الشخصية والنبرة، المعاينة، النشر)، ثم اضغط «نشر» ليصبح متاحًا للزوار.",
        },
        {
          q: "كيف أضيف معرفة للوكيل؟",
          // Aligned with post-ARCH-01 reality: file upload lands with ISSUE-015.
          a: "صفحة الوكيل ← تبويب «المعرفة»: أضف نصًا مباشرًا أو رابط صفحة أو أسئلة وأجوبة. تُفهرس المحتويات تلقائيًا وتُستخدم في الردود.",
        },
        {
          q: "الوكيل لا يعرف إجابة سؤال — ماذا يفعل؟",
          a: "يقول إنه لا يعرف ويعرض تحويل العميل لفريق بشري بدل اختلاق إجابة. أضف المعرفة الناقصة من تبويب «المعرفة» وتُطبَّق فورًا.",
        },
      ],
    },
    {
      id: "channels",
      title: "القنوات والتكامل",
      faqs: [
        {
          q: "كيف أثبّت ويدجت المحادثة على موقعي؟",
          a: "«القنوات» ← «نسخ كود التضمين»، ثم الصقه قبل نهاية <body> في موقعك. خصّص اللون ورسالة الترحيب واسم الوكيل من إعدادات الوكيل.",
        },
        {
          q: "كيف أربط واتساب؟",
          a: "«القنوات» ← واتساب: أدخل رقم الهاتف بالصيغة الدولية واسم العرض (اختياري)، ثم اضغط «ربط». للربط الحقيقي عبر Meta Cloud API يُضبط رابط الويب هوك https://نطاقك/api/webhooks/whatsapp ورمز التحقق من متغيرات البيئة عند النشر — التفاصيل في ملف README للمستودع.",
        },
      ],
    },
    {
      id: "team",
      title: "الفريق والصلاحيات",
      faqs: [
        {
          q: "ما صلاحيات كل دور في الفريق؟",
          a: "المالك: كل الصلاحيات. مدير المساحة: الفريق والوكلاء دون الفواتير. مدير الوكلاء: الوكلاء والمعرفة وصندوق الوارد والمحادثات. موظف الدعم: صندوق الوارد والمحادثات فقط. المشاهد: قراءة فقط. هذه الأدوار تخص مساحتك فقط — إدارة منصة واصل منفصلة.",
        },
      ],
    },
    {
      id: "billing",
      title: "الحساب والفواتير",
      faqs: [
        {
          q: "كيف يعمل الحساب التجريبي والترقية؟",
          // Mode-aware billing truth (QA S5): sandbox = local activation with no
          // charge; live = Saudi PSP/Stripe once configured; unavailable = no
          // activation + sales contact. Never promise unconditional Stripe
          // checkout again — the string used to leak a payment promise the
          // server cannot honor yet.
          a: "كل حساب يبدأ بتجربة 14 يومًا (العداد أعلى اللوحة)، وبعدها فعّل خطة ذاتيًا من صفحة الفوترة داخل التطبيق — في الوضع الحالي بدون أي رسوم، والدفع المباشر يُفعّل عند ربط مزود مدفوعات سعودي معتمد. حصة الرسائل الشهرية ظاهرة في الشريط الجانبي.",
        },
      ],
    },
    {
      id: "security",
      title: "الأمان والخصوصية",
      faqs: [
        {
          q: "بيانات عملائي آمنة؟ وهل يمكن حذفها؟",
          a: "نعم — بياناتك معزولة تمامًا وأسرار التكامل مشفّرة. يمكنك تصدير كل البيانات أو حذفها نهائيًا من «الإعدادات ← البيانات»، وتحديد مدة الاحتفاظ (90/180/365 يومًا) وفق نظام حماية البيانات الشخصية.",
        },
      ],
    },
    {
      id: "dev",
      title: "واجهة المطورين",
      faqs: [
        {
          q: "كيف أرسل رسالة للوكيل عبر REST API؟",
          a: `أنشئ مفتاح API من «الإعدادات ← التكاملات» ثم: \u2066POST /api/v1/messages\u2069 مع الترويسة \u2066Authorization: Bearer wasil_…\u2069 والمحتوى JSON \u2066{"publicId", "message"}\u2069 حيث publicId هو معرّف الوكيل العام. الرد JSON يجمع الرد الكامل مع الاقتباسات. الحد 30 طلبًا/دقيقة لكل IP، وتُحتسب الرسائل من الحصة الشهرية.`,
        },
        {
          q: "ما أحداث الويب هوك المتاحة؟",
          a: "lead.created و conversation.escalated و appointment.created — يُرسل كل حدث كـ POST موقّع HMAC-SHA256 في الترويسة \u2066x-wasil-signature\u2069 بصيغة \u2066sha256=…\u2069، ويمكنك اختبار الاستقبال بزر «اختبار» في صفحة التكاملات.",
        },
      ],
    },
  ],
  en: [
    {
      id: "start",
      title: "Getting started & agents",
      faqs: [
        {
          q: "How do I create my first agent?",
          a: "Agents → Create agent: complete the 6-step wizard (business info, purpose, knowledge, persona & tone, preview, publish), then press Publish to go live.",
        },
        {
          q: "How do I add knowledge to my agent?",
          // Aligned with post-ARCH-01 reality: file upload lands with ISSUE-015.
          a: "Agent → Knowledge tab: add raw text, a web URL, or Q&A pairs. Everything is indexed automatically and used in answers.",
        },
        {
          q: "My agent doesn't know an answer — what happens?",
          a: "It admits it doesn't know and offers a human handoff instead of guessing. Add the missing content in the Knowledge tab — it applies immediately.",
        },
      ],
    },
    {
      id: "channels",
      title: "Channels & integrations",
      faqs: [
        {
          q: "How do I embed the widget on my website?",
          a: "Channels → copy the embed snippet, then paste it before </body>. Customize color, welcome message, and agent name in the agent's settings.",
        },
        {
          q: "How do I connect WhatsApp?",
          a: "Channels → WhatsApp: enter the phone number in international format and an optional display name, then press Connect. For the real Meta Cloud API integration the webhook URL https://your-domain/api/webhooks/whatsapp and the verify token are configured via environment variables at deploy time — see the repository README for details.",
        },
      ],
    },
    {
      id: "team",
      title: "Team & roles",
      faqs: [
        {
          q: "What can each team role do?",
          a: "Owner: everything. Admin: team and agents, without billing. Agent Manager: agents, knowledge, inbox, and conversations. Support Agent: inbox and conversations only. Viewer: read-only. These apply to your workspace — Wasil platform administration is separate.",
        },
      ],
    },
    {
      id: "billing",
      title: "Account & billing",
      faqs: [
        {
          q: "How does the trial and upgrading work?",
          // Mode-aware billing truth (QA S5) — see the AR twin above.
          a: "Every account starts with a 14-day trial (countdown at the top). Then activate a plan self-serve from the in-app Billing page — currently free of charge in sandbox mode; live payments turn on once a licensed Saudi payment provider is connected. Your monthly message quota shows in the sidebar.",
        },
      ],
    },
    {
      id: "security",
      title: "Security & privacy",
      faqs: [
        {
          q: "Is my customers' data safe? Can I delete it?",
          a: "Yes — your data is fully isolated and integration secrets are encrypted. Export or permanently delete everything under Settings → Data; retention is configurable (90/180/365 days) per PDPL.",
        },
      ],
    },
    {
      id: "dev",
      title: "Developer API",
      faqs: [
        {
          q: "How do I message an agent over the REST API?",
          a: 'Create an API key under Settings → Integrations, then POST /api/v1/messages with the header Authorization: Bearer wasil_… and a JSON body {"publicId" (the agent\'s public id), "message"}. The reply arrives as one JSON answer with citations. Rate limit: 30 requests/min per IP; messages count against your monthly quota.',
        },
        {
          q: "Which webhook events can I subscribe to?",
          a: "lead.created, conversation.escalated and appointment.created — each arrives as an HMAC-SHA256 signed POST in the x-wasil-signature header (sha256=…). Use the Test button on the Integrations page to verify your receiver.",
        },
      ],
    },
  ],
};
