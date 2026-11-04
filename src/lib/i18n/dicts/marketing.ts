// Marketing landing dictionary — owned by Task 2-a (landing page).
// Arabic-first copy, native Saudi tone; full English mirror. All UI strings
// rendered by src/components/marketing/* resolve from this namespace.
//
// Deliberately NO "use client": this is a pure data module that must be
// importable from SERVER components too — legal-page.tsx (async server
// component) reads it directly, and a client directive here hands server
// code a client-reference stub instead of the actual strings (runtime
// crash: "Cannot read properties of undefined (reading 'landing')").

export const marketing = {
  ar: {
    landing: {
      // ── Header / nav ───────────────────────────────────────────────
      navFeatures: "المميزات",
      navHow: "كيف يعمل",
      navSolutions: "الحلول",
      navPricing: "الأسعار",
      navFaq: "الأسئلة الشائعة",
      navSignIn: "تسجيل الدخول",
      navStart: "ابدأ مجانًا",
      langBtn: "EN",
      a11yLang: "التبديل إلى الإنجليزية",
      a11yMainNav: "تنقل الصفحة الرئيسية",
      authDialogTitle: "إنشاء حساب أو تسجيل الدخول",
      authDialogDesc: "أنشئ حسابك خلال دقيقة، أو جرّب المنصة بحساب تجريبي جاهز.",

      // ── Hero ───────────────────────────────────────────────────────
      heroBadge: "منصة سعودية أولًا 🇸🇦",
      heroTitle1: "وظّف موظفًا ذكيًا يخدم عملاءك 24/7",
      heroTitle2: "بالعربية فصيحًا وبسعودي لبق",
      heroSub:
        "يرد على استفسارات عملائك من معرفتك الخاصة، يجمع العملاء المحتملين، يستقبل طلبات المواعيد، ويحوّل للموظفين عند الحاجة — على موقعك وواتساب.",
      ctaStart: "ابدأ تجربتك المجانية",
      ctaDemo: "جرّب الوكيل الآن",
      trustReady: "جاهز خلال 5 دقائق",
      trustBilingual: "عربي + إنجليزي",
      trustHandoff: "تسليم فوري لموظف بشري",
      trustNoCode: "بدون كود",

      // ── Hero chat mock ─────────────────────────────────────────────
      chatAgentName: "مساعد واصل",
      chatAgentStatus: "متصل الآن",
      chatAiChip: "وكيل ذكي",
      chatCite: "سياسة الشحن",
      chatLeadBadge: "عميل محتمل جديد",
      chatTyping: "يكتب الآن…",
      chatInputPh: "اكتب رسالتك…",
      chatQ1: "كم سعر شحن الرياض؟",
      // ASCII hyphen in "2-3" (not en-dash): a bare en-dash between digits in an
      // RTL sentence breaks the number run apart — bidi safety.
      chatA1: "شحن الرياض 25 ر.س ويصل خلال 2-3 أيام عمل، والتوصيل مجاني للطلبات فوق 200 ر.س.",
      chatQ2: "حلو، أبغى أطلب 3 قطع لمكتبي",
      chatA2: "تمام! سجّلنا طلبك كعميل محتمل — يتواصل معك مندوبنا اليوم لتأكيد التفاصيل.",
      floatWhatsapp: "واتساب متصل",
      // U+200E (LRM) keeps "+1" a single LTR run: without it the bare sign
      // detaches and renders as "1+" next to the Arabic text.
      floatLead: "عميل محتمل جديد \u200E+1",
      floatAppt: "موعد مطلوب",
      chatAria: "محادثة تجريبية توضح كيف يخدم وكيل واصل عملاءك",

      // ── Facts band (product capabilities — not traction claims) ────
      fact1Value: "5 دقائق",
      fact1Label: "لإطلاق وكيلك الذكي",
      fact2Value: "24/7",
      fact2Label: "رد فوري على عملائك",
      fact3Value: "عربي/إنجليزي",
      fact3Label: "بلغة عميلك يرد",
      fact4Value: "1 نقرة",
      fact4Label: "تسليم لموظف بشري",

      // ── Sections shared ────────────────────────────────────────────
      featuresEyebrow: "لماذا واصل",
      featuresTitle: "مميزات تخدم أعمالك، لا مجرد محادثات",
      featuresSub:
        "بنينا واصل من اليوم الأول للسوق السعودي: لغة عربية أصيلة، إجراءات بأمان، وقياس واضح لما يحققه وكيلك.",
      howEyebrow: "كيف يعمل",
      howTitle: "من الصفر إلى وكيل يعمل — في أربع خطوات",
      howSub: "لا تحتاج مبرمجًا ولا وقتًا طويلًا. جهّز وكيلك اليوم وواجّه عملاءك الليلة.",
      solutionsEyebrow: "الحلول",
      solutionsTitle: "وكيل واحد يخدم مجالك",
      solutionsSub: "أمثلة حقيقية لكيفية عمل واصل في أنشطة سعودية مختلفة.",
      pricingEyebrow: "الأسعار",
      pricingTitle: "خطط واضحة تنمو مع نشاطك",
      pricingSub: "ابدأ مجانًا وارتقِ عندما يكبر نشاطك — بدون رسوم مخفية.",
      faqEyebrow: "الأسئلة الشائعة",
      faqTitle: "كل ما تود معرفته قبل ما تبدأ",

      // ── Features (differentiators) ─────────────────────────────────
      feature1Title: "ذكاء عربي أصلي",
      feature1Desc:
        "فصحى واضحة ولغة سعودية ودودة، مع دعم كامل للاتجاه من اليمين لليسار والتبديل بين العربية والإنجليزية.",
      feature2Title: "نتائج أعمال لا مجرد محادثات",
      feature2Desc: "يقيس العملاء المحتملين وطلبات المواعيد والحلول الفعلية — تعرف بالضبط ماذا أنجز وكيلك.",
      feature3Title: "إنشاء بدون كود",
      feature3Desc: "معالج مباشر يفهمه صاحب العمل: صف نشاطك، أضف ملفاتك أو موقعك، وانتهى.",
      feature4Title: "إجراءات بضوابط آمنة",
      feature4Desc: "يجمع بيانات ويستقبل طلبات مواعيد ضمن صلاحيات تحددها أنت — لا خطوة خارج ما تسمح به.",
      feature5Title: "تعاون إنسان + ذكاء",
      feature5Desc: "صندوق وارد مشترك يسلّم المحادثة لموظفك بسلاسة دون إزعاج العميل.",
      feature6Title: "شفافية كاملة",
      feature6Desc: "اعرف استهلاكك وتكاليفك وأداء إجابات وكيلك بوضوح — بدون مفاجآت في الفاتورة.",

      // ── Features bento showcase ────────────────────────────
      // ASCII hyphen in "2-3": a bare en-dash between digits breaks the RTL number run.
      chartLast7: "آخر ٧ أيام",
      metricConvos: "محادثة تم حلها",
      metricLeads: "عميل محتمل",
      metricAppts: "طلب موعد",
      bentoArQ: "توصّلون للدمام؟ وكم ياخذ الطلب؟",
      bentoArReply: "أكيد! نوصل للدمام خلال 2-3 أيام، والشحن 25 ر.س — تحب أسجّل طلبك؟",

      // ── How it works ───────────────────────────────────────────────
      howStep1Title: "أنشئ وكيلك",
      howStep1Desc: "اكتب اسم نشاطك وهدفه بجملة واضحة — هذا كل المطلوب للبدء.",
      howStep2Title: "علّمه أعمالك",
      howStep2Desc: "ملفات PDF وWord أو موقعك أو أسئلة وأجوبة — يتعلم منها ويرد بمعلومات حقيقية.",
      howStep3Title: "جرّبه قبل النشر",
      howStep3Desc: "ساحة تجربة فورية بالعربية والإنجليزية، تتأكد من إجاباته قبل أن يراها عملاؤك.",
      howStep4Title: "انشره على قنواتك",
      howStep4Desc: "سطر كود واحد لموقعك، وربط واتساب بخطوات موجّهة.",

      // ── Solutions ──────────────────────────────────────────────────
      solEcomTitle: "التجارة الإلكترونية",
      solEcomDesc: "الرد على أسئلة الشحن والإرجاع والمنتجات + التقاط الطلبات.",
      solRealtorTitle: "العقارات",
      solRealtorDesc: "تأهيل العملاء وجدولة معاينات.",
      solProTitle: "الخدمات المهنية",
      solProDesc: "رد فوري على الاستفسارات وحجز الاستشارات.",
      solApptTitle: "المواعيد والحجوزات",
      solApptDesc: "عيادات وصالونات ومراكز تدريب — طلب موعد يصل فريقك للتنظيم.",
      // Mini chat scenarios shown inside each solution card (Saudi tone).
      // ASCII hyphen in "2-3": a bare en-dash between digits breaks the RTL number run.
      solEcomQ: "القميص متوفر بمقاس L؟ وكم مدة التوصيل؟",
      solEcomA: "متوفر! التوصيل 2-3 أيام و25 ر.س — تحب أكمّل طلبك؟",
      solRealtorQ: "أبغى فيلا 4 غرف في الياسمين، ميزانيتي 2 مليون",
      solRealtorA: "عندنا 3 فلل مطابقة — أرتّب لك معاينة بكرة بعد العصر؟",
      solProQ: "كم سعر استشارة تأسيس شركات؟",
      solProA: "300 ر.س للساعة — أحجز لك مع المستشار الثلاثاء 10 صباحًا؟",
      solApptQ: "أبغى أقرب موعد لتنظيف الأسنان",
      solApptA: "أقرب موعد بكرة 4:30 عصرًا مع د. سارة — أؤكده لك؟",

      // ── Pricing ────────────────────────────────────────────────────
      priceFree: "مجانًا",
      // fmtSAR already renders the currency ("449 ر.س") — the unit adds only the cadence.
      priceUnit: "/ شهريًا",
      popularBadge: "الأكثر اختيارًا",
      pricingCta: "ابدأ الآن",
      pricingNote:
        "الأسعار شهريًا. تُعرض ضريبة القيمة المضافة عند الدفع. الدفع يتطلب مزود مدفوعات سعودي (قريبًا).",
      pricingEnterprise: "الخطة المؤسسية بتسعير مخصص — تواصل معنا.",

      // ── FAQ ────────────────────────────────────────────────────────
      faqQ1: "هل يفهم اللهجة السعودية؟",
      faqA1:
        "يفهم الفصحى والعربية المحكية الشائعة، ويرد بلغة العميل — والدقة تتحسن كلما اختبرت وكيلك في ساحة التجربة.",
      faqQ2: "كيف يتعلم الوكيل عن أعمالي؟",
      faqA2:
        "ارفع ملفاتك أو دله على موقعك أو أضف أسئلة وأجوبة، ويجيب من مصادر حقيقية فقط ولا يخترع معلومات.",
      faqQ3: "هل يستطيع موظف بشري تولي المحادثة؟",
      faqA3: "نعم — التسليم فوري، وتتوقف الردود الآلية أثناء تدخل الموظف، ويمكن استئنافها متى شئت.",
      faqQ4: "كيف تُحسب التكلفة؟",
      faqA4: "باقة شهرية بحدود واضحة، مع شفافية كاملة لاستهلاك الرسائل داخل لوحتك.",
      faqQ5: "هل بياناتي آمنة؟",
      faqA5:
        "عزل كامل لبيانات كل عميل، صلاحيات فريق دقيقة، وسجل تدقيق — بمعايير الأمان المطلوبة للسوق السعودي.",

      // ── Final CTA ──────────────────────────────────────────────────
      finalTitle: "جاهز تخدم عملائك أسرع؟",
      finalSub: "أنشئ وكيلك اليوم — خلال 5 دقائق يكون على موقعك وواتساب يخدم عملاءك.",
      finalCta: "ابدأ مجانًا الآن",

      // ── Footer ─────────────────────────────────────────────────────
      footerTagline:
        "منصة سعودية لإنشاء موظفين أذكياء يخدمون عملاءك بالعربية والإنجليزية — على موقعك وواتساب.",
      footerProduct: "المنتج",
      footerResources: "الموارد",
      footerPrivacy: "الخصوصية",
      footerTerms: "الشروط والأحكام",
      footerHelp: "المساعدة",
      footerRights: "© 2025 واصل AI — صُنع في السعودية",
      footerTop: "العودة للأعلى",

      // ── TrustStrip (testimonials heading) ─────────────────────────
      trustTitle: "ماذا يقول أصحاب الأعمال عن واصل؟",
      trustAria: "آراء العملاء",

      // ── Legal dialogs (explicit DRAFT) ─────────────────────────────
      legalDraftBadge: "مسودة للمراجعة القانونية",
      legalPrivacyTitle: "سياسة الخصوصية",
      legalPrivacyBody:
        "هذه مسودة أولية تُعرض للمراجعة القانونية قبل النشر النهائي. نجمع البيانات اللازمة لتشغيل الخدمة فقط: بيانات حسابك، ومحتوى مصادر المعرفة التي ترفعها، وبيانات الاستخدام. نستخدمها حصرًا لتقديم الخدمة ودعمها وتحسينها، مع عزل كامل لبيانات كل عميل، ولا نستخدم بيانات عملائك للتسويق مع أي طرف ثالث. ستُستكمل تفاصيل مدة الاحتفاظ والحذف وجهات المعالجة بعد إقرار النسخة النهائية.",
      legalTermsTitle: "الشروط والأحكام",
      legalTermsBody:
        "هذه مسودة أولية تُعرض للمراجعة القانونية قبل النشر النهائي. توفّر واصل AI منصة لإنشاء وكلاء محادثة أذكياء يخدمون عملاءك، وتبقى مسؤولية دقة إجابات الوكيل ومحتوى مصادر المعرفة على النشاط المشترك. تُحدد حدود الاستخدام والاشتراكات في صفحة الأسعار، ويحق للمنصة إيقاف الحسابات المخالفة. ستُستكمل بنود الاسترجاع والإلغاء وحل النزاعات بعد إقرار النسخة النهائية.",
    },
  },
  en: {
    landing: {
      // ── Header / nav ───────────────────────────────────────────────
      navFeatures: "Features",
      navHow: "How it works",
      navSolutions: "Solutions",
      navPricing: "Pricing",
      navFaq: "FAQ",
      navSignIn: "Sign in",
      navStart: "Start free",
      langBtn: "عربي",
      a11yLang: "Switch to Arabic",
      a11yMainNav: "Landing page navigation",
      authDialogTitle: "Create an account or sign in",
      authDialogDesc: "Set up your account in a minute, or explore the platform with a ready demo account.",

      // ── Hero ───────────────────────────────────────────────────────
      heroBadge: "Saudi-first platform 🇸🇦",
      // Kept ≤ ~64 chars total so the H1 wraps to ≤3 lines at the EN 48px cap
      // (AR carries the longer, richer phrasing at its larger step-up).
      heroTitle1: "Hire an AI employee that serves customers 24/7",
      heroTitle2: "in fluent Saudi Arabic",
      heroSub:
        "It answers your customers' questions from your own knowledge, captures leads, takes appointment requests, and hands over to your team when needed — on your website and WhatsApp.",
      ctaStart: "Start your free trial",
      ctaDemo: "Try the agent now",
      trustReady: "Ready in 5 minutes",
      trustBilingual: "Arabic + English",
      trustHandoff: "Instant human handoff",
      trustNoCode: "No code",

      // ── Hero chat mock ─────────────────────────────────────────────
      chatAgentName: "Wasil Assistant",
      chatAgentStatus: "Online",
      chatAiChip: "AI agent",
      chatCite: "Shipping policy",
      chatLeadBadge: "New lead captured",
      chatTyping: "Typing…",
      chatInputPh: "Type a message…",
      chatQ1: "How much is shipping to Riyadh?",
      chatA1: "Shipping to Riyadh is SAR 25 and arrives in 2–3 business days — free delivery on orders over SAR 200.",
      chatQ2: "Nice, I'd like to order 3 pieces for my office",
      chatA2: "Done! I've logged your request as a lead — our rep will contact you today to confirm the details.",
      floatWhatsapp: "WhatsApp connected",
      floatLead: "New lead +1",
      floatAppt: "Appointment requested",
      chatAria: "Demo conversation showing how a Wasil agent serves customers",

      // ── Facts band ─────────────────────────────────────────────────
      fact1Value: "5 minutes",
      fact1Label: "to launch your agent",
      fact2Value: "24/7",
      fact2Label: "instant customer replies",
      fact3Value: "AR/EN",
      fact3Label: "in your customer's language",
      fact4Value: "1 click",
      fact4Label: "human handoff",

      // ── Sections shared ────────────────────────────────────────────
      featuresEyebrow: "Why Wasil",
      featuresTitle: "Features that run your business, not just chats",
      featuresSub:
        "Wasil is built from day one for the Saudi market: native Arabic, safe-by-default actions, and clear measurement of what your agent achieves.",
      howEyebrow: "How it works",
      howTitle: "From zero to a working agent — in four steps",
      howSub: "No developer, no long setup. Prepare your agent today and let it greet your customers tonight.",
      solutionsEyebrow: "Solutions",
      solutionsTitle: "One agent that serves your industry",
      solutionsSub: "Real examples of how Wasil works for different Saudi businesses.",
      pricingEyebrow: "Pricing",
      pricingTitle: "Clear plans that grow with your business",
      pricingSub: "Start free and upgrade as you grow — no hidden fees.",
      faqEyebrow: "FAQ",
      faqTitle: "Everything you want to know before you start",

      // ── Features ───────────────────────────────────────────────────
      feature1Title: "Native Arabic intelligence",
      feature1Desc:
        "Clear Modern Standard Arabic with a warm Saudi tone, full right-to-left support, and seamless Arabic/English switching.",
      feature2Title: "Business outcomes, not just conversations",
      feature2Desc:
        "Measures leads captured, appointment requests, and actual resolutions — you know exactly what your agent accomplished.",
      feature3Title: "No-code setup",
      feature3Desc:
        "A wizard any business owner understands: describe your business, add your files or website, and you're done.",
      feature4Title: "Actions with safe guardrails",
      feature4Desc:
        "Collects data and takes appointment requests within permissions you define — nothing beyond what you allow.",
      feature5Title: "Human + AI teamwork",
      feature5Desc:
        "A shared inbox that hands the conversation to your employee smoothly, without bothering the customer.",
      feature6Title: "Full transparency",
      feature6Desc: "Know your usage, costs, and your agent's answer quality — no billing surprises.",

      // ── Features bento showcase ────────────────────────────
      chartLast7: "Last 7 days",
      metricConvos: "Conversations resolved",
      metricLeads: "Leads captured",
      metricAppts: "Appointment requests",
      bentoArQ: "Do you deliver to Dammam? How long does an order take?",
      bentoArReply: "We deliver to Dammam in 2-3 business days — shipping is SAR 25. Want me to log your order?",

      // ── How it works ───────────────────────────────────────────────
      howStep1Title: "Create your agent",
      howStep1Desc: "Write your business name and goal in one clear sentence — that's all it takes to start.",
      howStep2Title: "Teach it your business",
      howStep2Desc: "PDF and Word files, your website, or Q&A pairs — it learns and answers from real sources.",
      howStep3Title: "Test before publishing",
      howStep3Desc:
        "An instant playground in Arabic and English — verify its answers before your customers see them.",
      howStep4Title: "Publish to your channels",
      howStep4Desc: "One line of code for your website, and guided steps to connect WhatsApp.",

      // ── Solutions ──────────────────────────────────────────────────
      solEcomTitle: "E-commerce",
      solEcomDesc: "Answers shipping, returns, and product questions + captures orders.",
      solRealtorTitle: "Real estate",
      solRealtorDesc: "Qualifies leads and schedules property viewings.",
      solProTitle: "Professional services",
      solProDesc: "Instant answers to inquiries and consultation bookings.",
      solApptTitle: "Appointments & bookings",
      solApptDesc: "Clinics, salons, and training centers — appointment requests land with your team to organize.",
      // Mini chat scenarios shown inside each solution card.
      solEcomQ: "Is the shirt available in size L? How long is delivery?",
      solEcomA: "Yes! Delivery in 2-3 days for SAR 25 — shall I complete your order?",
      solRealtorQ: "I want a 4-bedroom villa in Al Yasmin, budget SAR 2M",
      solRealtorA: "We have 3 matching villas — shall I arrange a viewing tomorrow afternoon?",
      solProQ: "How much is a company formation consultation?",
      solProA: "SAR 300 per hour — shall I book you with the consultant on Tuesday at 10 AM?",
      solApptQ: "What's the earliest teeth-cleaning appointment?",
      solApptA: "The earliest is tomorrow 4:30 PM with Dr. Sara — shall I confirm it?",

      // ── Pricing ────────────────────────────────────────────────────
      priceFree: "Free",
      // fmtSAR already renders the currency ("SAR 449") — the unit adds only the cadence.
      priceUnit: "/ month",
      popularBadge: "Most popular",
      pricingCta: "Get started",
      pricingNote:
        "Prices are monthly. VAT is shown at checkout. Payments require a Saudi payment provider (coming soon).",
      pricingEnterprise: "Need an enterprise plan with custom pricing? Talk to us.",

      // ── FAQ ────────────────────────────────────────────────────────
      faqQ1: "Does it understand the Saudi dialect?",
      faqA1:
        "It understands Modern Standard Arabic and common spoken Arabic, and replies in your customer's language — accuracy improves as you test it in the playground.",
      faqQ2: "How does the agent learn about my business?",
      faqA2:
        "Upload your files, point it to your website, or add Q&A pairs — it answers only from real sources and never invents information.",
      faqQ3: "Can a human employee take over the conversation?",
      faqA3:
        "Yes — handoff is instant, automated replies pause while the employee is engaged, and can resume anytime you like.",
      faqQ4: "How is the cost calculated?",
      faqA4: "A monthly plan with clear limits, plus full transparency of message usage inside your dashboard.",
      faqQ5: "Is my data safe?",
      faqA5:
        "Full isolation of each customer's data, fine-grained team permissions, and an audit log — built to the security standards required for the Saudi market.",

      // ── Final CTA ──────────────────────────────────────────────────
      finalTitle: "Ready to serve your customers faster?",
      finalSub: "Create your agent today — within 5 minutes it's on your website and WhatsApp serving customers.",
      finalCta: "Start free now",

      // ── Footer ─────────────────────────────────────────────────────
      footerTagline:
        "A Saudi platform for creating AI employees that serve your customers in Arabic and English — on your website and WhatsApp.",
      footerProduct: "Product",
      footerResources: "Resources",
      footerPrivacy: "Privacy",
      footerTerms: "Terms of Service",
      footerHelp: "Help",
      footerRights: "© 2025 Wasil AI — Made in Saudi Arabia",
      footerTop: "Back to top",

      // ── TrustStrip (testimonials heading) ─────────────────────────
      trustTitle: "What business owners say about Wasil",
      trustAria: "Customer testimonials",

      // ── Legal dialogs (explicit DRAFT) ─────────────────────────────
      legalDraftBadge: "Draft — pending legal review",
      legalPrivacyTitle: "Privacy Policy",
      legalPrivacyBody:
        "This is an initial draft shown for legal review before final publication. We collect only the data needed to run the service: your account details, the knowledge content you upload, and usage data. We use it solely to provide, support, and improve the service, with full isolation of each customer's data, and we never use your customers' data for third-party marketing. Retention, deletion, and processor details will be completed once the final version is approved.",
      legalTermsTitle: "Terms of Service",
      legalTermsBody:
        "This is an initial draft shown for legal review before final publication. Wasil AI provides a platform for creating AI conversation agents that serve your customers; responsibility for the agent's answer accuracy and knowledge content remains with the subscribing business. Usage limits and subscriptions are defined on the pricing page, and the platform may suspend violating accounts. Refund, cancellation, and dispute clauses will be completed once the final version is approved.",
    },
  },
} as const;
