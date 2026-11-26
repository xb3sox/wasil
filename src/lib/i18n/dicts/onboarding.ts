"use client";
// Onboarding checklist dictionary — Task 1-f (Wave P23). Namespace root key:
// "onboarding"; registered centrally in i18n/index.tsx; referenced from the UI
// as t("onboarding.xxx"). Backs the dismissable setup card mounted above the
// overview view (src/components/app/onboarding/**) — every step string is keyed
// by the /api/onboarding step ids so the copy travels with the real data.
// ISSUE-065 parity: every key ships in ar + en, verbatim symmetrical.

export const onboarding = {
  ar: {
    onboarding: {
      // Card header
      title: "ابدأ مع واصل",
      subtitle: "خطوات سريعة تُطلق وكيلك الذكي وتوصله بعملائك",
      progressLabel: "أكملت {done} من {total} خطوات",
      progressFraction: "{done}/{total}",
      // Header dots menu
      options: "خيارات إضافية",
      dismissMenu: "إخفاء قائمة الإعداد",
      // Steps (keys mirror /api/onboarding step ids)
      steps: {
        createAgent: {
          title: "أنشئ وكيلك الذكي الأول",
          desc: "اختر هدفه وأسلوبه، وسيتولى محادثات عملائك بالعربية والإنجليزية.",
          cta: "إنشاء وكيل",
        },
        addKnowledge: {
          title: "أضف مصادر المعرفة",
          desc: "ارفع رابط موقعك أو نصًا مباشرًا أو أسئلة شائعة، ليجيب الوكيل من معلومات عملك أنت.",
          cta: "إضافة مصدر",
        },
        testAgent: {
          title: "جرّب الوكيل في ساحة التجربة",
          desc: "أرسل رسالة تجريبية وتأكد أن الردود تناسب أسلوب عملك قبل الانطلاق.",
          cta: "فتح ساحة التجربة",
        },
        publishAgent: {
          title: "انشر وكيلك",
          desc: "فعّل الوكيل من صفحته ليبدأ العمل — النشر خطوة واحدة ولا يحتاج رمزًا.",
          cta: "نشر الوكيل",
        },
        embedWidget: {
          title: "ثبّت الويدجت على موقعك",
          desc: "انسخ رمز التثبيت من تبويب «الويدجت» وأضفه في موقعك — تُكتمل الخطوة تلقائيًا عند أول تحميل حقيقي خارجي.",
          cta: "نسخ رمز التثبيت",
        },
        connectWhatsapp: {
          title: "اربط واتساب للأعمال",
          desc: "اربط رقم واتساب رسمي ليرد الوكيل على عملائك في محادثاتهم اليومية.",
          cta: "ربط واتساب",
        },
        inviteTeam: {
          title: "ادعُ فريقك",
          desc: "أضف زملاءك لمتابعة المحادثات والعمل على العملاء المحتملين معًا.",
          cta: "دعوة زميل",
        },
      },
      // Row states
      doneLabel: "تم",
      stepDoneSr: " — مكتملة",
      lockedNote: "هذه الخطوة تتطلب صلاحية مدير",
      // All-complete celebration (quiet)
      allDoneTitle: "أحسنت — اكتمل الإعداد",
      allDoneDesc: "وكيلك الذكي جاهز يخدم عملاءك. تابع أداءه وأثره من لوحة التحكم.",
      allDoneDismiss: "إخفاء البطاقة",
    },
  },
  en: {
    onboarding: {
      // Card header
      title: "Get started with Wasil",
      subtitle: "A few quick steps to launch your AI agent and connect it to your customers",
      progressLabel: "{done} of {total} steps completed",
      progressFraction: "{done}/{total}",
      // Header dots menu
      options: "More options",
      dismissMenu: "Hide the setup checklist",
      // Steps (keys mirror /api/onboarding step ids)
      steps: {
        createAgent: {
          title: "Create your first AI agent",
          desc: "Pick its purpose and tone — it will handle customer conversations in Arabic and English.",
          cta: "Create agent",
        },
        addKnowledge: {
          title: "Add knowledge sources",
          desc: "Add your website link, direct text, or FAQs so the agent answers from your own business information.",
          cta: "Add a source",
        },
        testAgent: {
          title: "Test your agent in the playground",
          desc: "Send a test message and check the replies fit your business before going live.",
          cta: "Open playground",
        },
        publishAgent: {
          title: "Publish your agent",
          desc: "Activate the agent from its page — publishing is one click and needs no code.",
          cta: "Publish agent",
        },
        embedWidget: {
          title: "Embed the widget on your site",
          desc: "Copy the install snippet from the Widget tab and add it to your site — this step completes itself on the first real external load.",
          cta: "Copy install snippet",
        },
        connectWhatsapp: {
          title: "Connect WhatsApp Business",
          desc: "Link an official WhatsApp number so the agent replies inside your customers' daily chats.",
          cta: "Connect WhatsApp",
        },
        inviteTeam: {
          title: "Invite your team",
          desc: "Add colleagues to follow conversations and work on leads together.",
          cta: "Invite a teammate",
        },
      },
      // Row states
      doneLabel: "Done",
      stepDoneSr: " — completed",
      lockedNote: "This step requires an admin",
      // All-complete celebration (quiet)
      allDoneTitle: "Nice work — setup complete",
      allDoneDesc: "Your AI agent is ready to serve your customers. Follow its performance from the dashboard.",
      allDoneDismiss: "Hide this card",
    },
  },
} as const;
