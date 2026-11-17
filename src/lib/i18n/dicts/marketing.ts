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
      navCompare: "لماذا واصل",
      navPricing: "الأسعار",
      navFaq: "الأسئلة الشائعة",
      navSignIn: "تسجيل الدخول",
      navStart: "ابدأ مجانًا",
      langBtn: "EN",
      a11yLang: "التبديل إلى الإنجليزية",
      a11yMainNav: "تنقل الصفحة الرئيسية",

      // ── Hero ───────────────────────────────────────────────────────
      heroBadge: "منصة سعودية أولًا 🇸🇦",
      heroTitle1: "وظّف موظفًا ذكيًا يخدم عملاءك 24/7",
      heroTitle2: "بالعربية فصيحًا وبسعودي لبق",
      heroSub:
        "يرد على عملائك من قاعدة معرفتك، يجمع العملاء المحتملين، يستقبل طلبات المواعيد، ويسلّم لموظفك عند الحاجة — على موقعك وواتساب.",
      ctaStart: "ابدأ مجانًا",
      ctaDemo: "جرّب الوكيل",
      trustReady: "جاهز خلال 5 دقائق",
      trustBilingual: "عربي + إنجليزي",
      trustHandoff: "تسليم فوري لموظف بشري",
      trustNoCode: "بدون كود",
      trustPricing: "أسعار بالريال بلا مفاجآت",
      // Maps to the real TRIAL plan (priceSAR 0) — no invented offer.
      trustTrial: "تجربة مجانية",

      // ── Hero chat mock ─────────────────────────────────────────────
      chatAgentName: "وكيل واصل",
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
        "للسوق السعودي من اليوم الأول: عربية أصيلة، إجراءات آمنة، وقياس واضح لما يحققه وكيلك.",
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
      faqSub: "لم تجد إجابتك؟ مركز المساعدة فيه المزيد",

      // ── Features (differentiators) ─────────────────────────────────
      feature1Title: "ذكاء عربي أصلي",
      feature1Desc:
        "فصحى واضحة ولمسة سعودية، ودعم كامل للاتجاه من اليمين لليسار والتبديل بين اللغتين.",
      feature2Title: "نتائج أعمال لا مجرد محادثات",
      feature2Desc: "يقيس العملاء المحتملين والمواعيد والحلول — تعرف ماذا أنجز وكيلك.",
      feature3Title: "إنشاء بدون كود",
      feature3Desc: "صف نشاطك، أضف روابط صفحاتك أو أسئلة وأجوبة أو نصًا مباشرًا — وانتهى.",
      feature4Title: "إجراءات بضوابط آمنة",
      feature4Desc: "يجمع البيانات ويستقبل المواعيد ضمن صلاحيات تحددها أنت — لا أكثر.",
      feature5Title: "تعاون إنسان + ذكاء",
      feature5Desc: "صندوق وارد مشترك يسلّم المحادثة لموظفك بسلاسة دون إزعاج العميل.",
      feature6Title: "شفافية كاملة",
      feature6Desc: "اعرف استهلاكك وتكاليفك وأداء وكيلك — بدون مفاجآت في الفاتورة.",

      // ── Features bento showcase ────────────────────────────
      // ASCII hyphen in "2-3": a bare en-dash between digits breaks the RTL number run.
      chartLast7: "آخر 7 أيام",
      // Honesty label — the bento chart shows sample dashboard values, not
      // measured results; presenting them unlabeled is a compliance risk.
      chartSampleNote: "بيانات تجريبية للتوضيح",
      // Micro-caption on the sample metric chips (text-3xs, WAVE-F).
      sampleCaption: "بيانات تجريبية",
      metricConvos: "محادثة تم حلها",
      metricLeads: "عميل محتمل",
      metricAppts: "طلب موعد",
      bentoArQ: "توصّلون للدمام؟ وكم ياخذ الطلب؟",
      bentoArReply: "أكيد! نوصل للدمام خلال 2-3 أيام، والشحن 25 ر.س — تحب أسجّل طلبك؟",

      // ── How it works ───────────────────────────────────────────────
      howStep1Title: "أنشئ وكيلك",
      howStep1Desc: "اكتب اسم نشاطك وهدفه في جملة واحدة — هذا كل المطلوب.",
      howStep2Title: "علّمه أعمالك",
      howStep2Desc: "روابط صفحاتك أو أسئلة وأجوبة أو نص مباشر — يتعلم منها ويرد بمعلومات حقيقية.",
      howStep3Title: "جرّبه قبل النشر",
      howStep3Desc: "ساحة تجربة فورية بالعربية والإنجليزية، تتأكد من إجاباته قبل أن يراها عملاؤك.",
      howStep4Title: "انشره على قنواتك",
      howStep4Desc: "سطر كود واحد لموقعك، وربط واتساب بخطوات موجّهة.",
      // Inline conversion strip at the end of the mechanism story (the only
      // mid-page ask between hero and comparison — UX-RESEARCH funnel fix).
      howCtaLine: "كل هذا بدون كود — وبدون اجتماعات تهيئة.",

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
      // Template tags map to the REAL agent wizard templates
      // (src/lib/agent-templates.ts) — honest naming, no invented verticals.
      solTagEcom: "قالب التجارة الإلكترونية",
      solTagRealtor: "قالب العقارات",
      solTagPro: "قالب الخدمات المهنية",
      solTagAppt: "قالب المواعيد والحجوزات",

      // ── Comparison vs global platforms (category-level, honest) ────
      cmpEyebrow: "المقارنة",
      cmpTitle: "واصل مقابل المنصات العالمية",
      cmpSub:
        "المنصات العالمية قوية، لكنها لم تُبن للسوق السعودي أولًا — واصل نعم. المقارنة عامة، مستندة لما تعلنه تلك المنصات على مواقعها الرسمية.",
      cmpColWasil: "واصل",
      cmpColOthers: "منصات عالمية شائعة",
      cmpRow1Label: "اللغة",
      cmpRow1Wasil: "عربي أولًا: يرد بالسعودي اللبق، وواجهة RTL أصلية بالكامل",
      cmpRow1Others: "العربية غالبًا طبقة ترجمة عامة ضمن قائمة لغات",
      cmpRow2Label: "التسعير",
      cmpRow2Wasil: "اشتراك شهري واضح بالريال — بلا نظام رصيد ولا رسوم مخفية",
      cmpRow2Others: "رصيد بالدولار مع شحن تلقائي ورسوم إضافية (علامة تجارية، تخزين…)",
      cmpRow3Label: "القنوات",
      cmpRow3Wasil: "موقعك + واتساب من اليوم الأول",
      cmpRow3Others: "قنوات إضافية تُفتح بمستويات أعلى أو رسوم إضافية",
      cmpRow4Label: "فريقك مع الذكاء",
      cmpRow4Wasil: "صندوق وارد مشترك: الذكاء والبشر في نفس المحادثة بتسليم فوري",
      cmpRow4Others: "الصندوق المشترك غالبًا مقفول في الخطط المتوسطة والعلوية",
      cmpRow5Label: "التجربة قبل الاشتراك",
      cmpRow5Wasil: "جرّب وكيلًا حقيقيًا الآن على هذه الصفحة — قبل أي تسجيل",
      cmpRow5Others: "العرض التجريبي غالبًا خلف نموذج تسجيل أو اجتماع",
      cmpRow6Label: "الإعداد",
      cmpRow6Wasil: "5 دقائق، بدون كود، وبلا اجتماعات تهيئة",
      cmpRow6Others: "التنفيذ غالبًا يحتاج اجتماعات إعداد أو مستشارًا",
      // Real column header for the capability list (the first header cell used
      // to repeat the first row's label — WAVE-F).
      cmpCapabilityHeader: "القدرة",
      // Summary strip under the table — rendered from the actual row count.
      cmpSummary: "{count} من {count} قدرات مضمّنة في واصل",

      // ── Capabilities band (verified platform facts) ───────────────
      capChannelsTitle: "قنوات وقدرات تعمل اليوم",
      capChannelsSub: "كل ما يلي مدمج في المنتج — لا قوائم انتظار ولا وعد مستقبلي.",
      capWidget: "ويدجت الموقع",
      capWhatsapp: "واتساب Cloud API",
      capApi: "API عام + Webhooks",
      capAppts: "طلبات المواعيد",
      capActions: "إجراءات API مخصصة",
      capHandoff: "تسليم بشري فوري",
      capSecurityTitle: "أمان بمستوى المؤسسات",
      capSecuritySub: "أساسيات تحمي بيانات نشاطك وبيانات عملائك.",
      capIsolation: "عزل كامل لبيانات كل نشاط",
      capRoles: "أدوار وصلاحيات دقيقة",
      capAudit: "سجل تدقيق",
      cap2fa: "تحقق بخطوتين (2FA)",
      // Capabilities section heading — the band previously jumped straight to
      // the two card h3s with no h2 in the document outline.
      capsEyebrow: "المنصة",
      capsTitle: "قنوات وأمان جاهزان من اليوم الأول",
      capsSub: "قنوات تواصل مع عملائك، حماية بيانات نشاطك، وضوابط فريقك — كلها مفعّلة افتراضيًا في كل خطة.",

      // ── Showcase / integrations (absorbs the capabilities band) ────
      showEyebrow: "التكاملات والقنوات",
      showTitle: "يتصل بموقعك وواتساب وفريقك",
      showSub: "كل ما يلي مدمج في المنتج اليوم — بلا قوائم انتظار ولا وعود مستقبلية.",
      // Channel rows — titles reuse capWidget/capApi; only the descriptions
      // are new. WhatsApp copy states the sandbox reality honestly (ISSUE-030).
      showRow1Desc: "سطر كود واحد يتركّب على أي موقع، بألوان علامتك، ويعمل بالعربية والإنجليزية.",
      showRow2Title: "واتساب جاهز للربط",
      showRow2Desc: "ربط موجّه عبر WhatsApp Business API — يعمل حاليًا في وضع التجربة حتى اكتمال اعتماد ميتا.",
      showRow3Desc: "مفاتيح API وويب هوك للأحداث: عميل محتمل جديد، تسليم لموظف، موعد جديد.",
      showBilling: "فوترة جاهزة عبر Stripe",

      // ── Pricing ────────────────────────────────────────────────────
      priceFree: "مجانًا",
      // fmtSAR already renders the currency ("449 ر.س") — the unit adds only the cadence.
      priceUnit: "/ شهريًا",
      priceUnitYear: "/ سنويًا",
      popularBadge: "الأكثر اختيارًا",
      pricingCta: "ابدأ الآن",
      // Per-plan CTA labels (WAVE-F): TRIAL opens the free plan; BUSINESS is
      // the sales path.
      planCtaTrial: "ابدأ مجانًا",
      planCtaSales: "تواصل مع المبيعات",
      // Billing-cadence toggle — presentational; checkout stays monthly today.
      billingMonthly: "شهري",
      billingAnnual: "سنوي",
      annualNote: "دفع سنوي — شهران مجانًا",
      annualCheckoutNote: "الدفع حاليًا شهري عند الاشتراك — السعر السنوي المعروض يوفّر شهرين.",
      // First feature row on paid tiers (GROWTH/BUSINESS).
      planEscalation: "كل ما في {plan}، بالإضافة إلى:",
      pricingNote:
        "الأسعار شهريًا. تُعرض ضريبة القيمة المضافة عند الدفع. الدفع يتطلب مزود مدفوعات سعودي (قريبًا).",
      pricingEnterprise: "الخطة المؤسسية بتسعير مخصص.",
      pricingSelfServe: "متاحة أيضًا ذاتيًا من صفحة الاشتراك داخل التطبيق",
      pricingEnterpriseCta: "تواصل معنا",

      // ── FAQ ────────────────────────────────────────────────────────
      faqQ1: "هل يفهم اللهجة السعودية؟",
      faqA1:
        "يفهم الفصحى والعربية الشائعة ويرد بلغة العميل — وجرّبه في ساحة التجربة لترتفع دقته.",
      faqQ2: "كيف يتعلم الوكيل عن أعمالي؟",
      faqA2:
        "أضف روابط صفحاتك أو دله على موقعك أو أسئلة وأجوبة — يجيب من قاعدة معرفتك فقط ولا يخترع.",
      faqQ3: "هل يستطيع موظف بشري تولي المحادثة؟",
      faqA3: "نعم — التسليم فوري، تتوقف الردود الآلية أثناء تدخل الموظف وتستأنف متى شئت.",
      faqQ4: "كيف تُحسب التكلفة؟",
      faqA4: "اشتراك شهري بحدود واضحة، واستهلاك الرسائل ظاهر في لوحتك.",
      faqQ5: "هل بياناتي آمنة؟",
      faqA5:
        "عزل كامل لبيانات كل عميل، صلاحيات دقيقة، وسجل تدقيق — بمعايير أمان السوق السعودي.",
      faqQ6: "ماذا تشمل التجربة المجانية؟",
      faqA6:
        "‏14 يومًا بوكلائين و100 رسالة شهريًا و5 مصادر معرفة — وعند انتهائها تتوقف الرسائل مؤقتًا حتى تختار خطة، وبياناتك لا تُفقد.",

      // ── Final CTA ──────────────────────────────────────────────────
      finalTitle: "جاهز تخدم عملائك أسرع؟",
      finalSub: "أنشئ وكيلك اليوم — خلال 5 دقائق يكون على موقعك وواتساب.",
      finalCta: "ابدأ مجانًا الآن",

      // ── Footer ─────────────────────────────────────────────────────
      footerTagline:
        "منصة سعودية: وكيل يخدم عملاءك بالعربية والإنجليزية — على موقعك وواتساب.",
      footerProduct: "المنتج",
      footerResources: "الموارد",
      footerPrivacy: "الخصوصية",
      footerTerms: "الشروط والأحكام",
      footerHelp: "المساعدة",
      footerRights: "واصل AI — صُنع في السعودية",
      footerTop: "العودة للأعلى",
      // Real contact used by the pricing enterprise mailto — reused verbatim.
      footerContact: "تواصل معنا",

      // ── TrustStrip (testimonials heading) ─────────────────────────
      trustTitle: "ماذا يقول أصحاب الأعمال عن واصل؟",
      trustAria: "آراء العملاء",
      trustNote: "أمثلة توضيحية لأعمال مماثلة تستخدم وكلاء محادثة.",
      // Marquee pause control (keyboard/AT pause — WCAG 2.2.2).
      trustPause: "إيقاف حركة الاقتباسات",
      trustPlay: "تشغيل حركة الاقتباسات",

      // ── Legal dialogs (explicit DRAFT) ─────────────────────────────
      legalDraftBadge: "مسودة للمراجعة القانونية",
      // Reading-surface metadata — was hardcoded in the component with a wrong
      // future year; now dict-driven and dated to the drafting cycle (WAVE-F).
      legalUpdated: "آخر تحديث: نوفمبر 2025",
      legalTocLabel: "محتويات الصفحة",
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
      navCompare: "Why Wasil",
      navPricing: "Pricing",
      navFaq: "FAQ",
      navSignIn: "Sign in",
      navStart: "Start free",
      langBtn: "عربي",
      a11yLang: "Switch to Arabic",
      a11yMainNav: "Landing page navigation",

      // ── Hero ───────────────────────────────────────────────────────
      heroBadge: "Saudi-first platform 🇸🇦",
      // Kept ≤ ~64 chars total so the H1 wraps to ≤3 lines at the EN 48px cap
      // (AR carries the longer, richer phrasing at its larger step-up).
      heroTitle1: "Hire an AI employee that serves customers 24/7",
      heroTitle2: "in fluent Saudi Arabic",
      heroSub:
        "Answers from your knowledge base, captures leads, takes appointment requests, and hands over to your team when needed — on your website and WhatsApp.",
      ctaStart: "Start free",
      ctaDemo: "Try the agent",
      trustReady: "Ready in 5 minutes",
      trustBilingual: "Arabic + English",
      trustHandoff: "Instant human handoff",
      trustNoCode: "No code",
      trustPricing: "Transparent SAR pricing",
      // Maps to the real TRIAL plan (priceSAR 0) — no invented offer.
      trustTrial: "Free trial",

      // ── Hero chat mock ─────────────────────────────────────────────
      chatAgentName: "Wasil Agent",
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
        "Built for the Saudi market from day one: native Arabic, safe actions, and clear measurement of what your agent achieves.",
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
      faqSub: "Can't find it? The Help Center has more",

      // ── Features ───────────────────────────────────────────────────
      feature1Title: "Native Arabic intelligence",
      feature1Desc:
        "Clear formal Arabic with a warm Saudi tone, full right-to-left support, and Arabic/English switching.",
      feature2Title: "Business outcomes, not just conversations",
      feature2Desc:
        "Tracks leads, appointments, and resolutions — you know exactly what your agent achieved.",
      feature3Title: "No-code setup",
      feature3Desc:
        "Describe your business, add page links, Q&A pairs, or direct text — done.",
      feature4Title: "Actions with safe guardrails",
      feature4Desc:
        "Collects data and takes appointments within permissions you set — nothing more.",
      feature5Title: "Human + AI teamwork",
      feature5Desc:
        "A shared inbox that hands the conversation to your employee smoothly, without bothering the customer.",
      feature6Title: "Full transparency",
      feature6Desc: "Know your usage, costs, and agent performance — no billing surprises.",

      // ── Features bento showcase ────────────────────────────
      chartLast7: "Last 7 days",
      // Honesty label — see the AR twin above.
      chartSampleNote: "Sample data for illustration",
      // Micro-caption on the sample metric chips — see the AR twin above.
      sampleCaption: "Sample data",
      metricConvos: "Conversations resolved",
      metricLeads: "Leads captured",
      metricAppts: "Appointment requests",
      bentoArQ: "Do you deliver to Dammam? How long does an order take?",
      bentoArReply: "We deliver to Dammam in 2-3 business days — shipping is SAR 25. Want me to log your order?",

      // ── How it works ───────────────────────────────────────────────
      howStep1Title: "Create your agent",
      howStep1Desc: "Write your business name and goal in one sentence — that's all.",
      howStep2Title: "Teach it your business",
      howStep2Desc: "Your website pages, Q&A pairs, or raw text — it learns and answers from real sources.",
      howStep3Title: "Test before publishing",
      howStep3Desc:
        "An instant playground in Arabic and English — verify its answers before your customers see them.",
      howStep4Title: "Publish to your channels",
      howStep4Desc: "One line of code for your website, and guided steps to connect WhatsApp.",
      // Inline conversion strip at the end of the mechanism story (the only
      // mid-page ask between hero and comparison — UX-RESEARCH funnel fix).
      howCtaLine: "All of this without code — and without setup meetings.",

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
      // Template tags map to the REAL agent wizard templates
      // (src/lib/agent-templates.ts) — honest naming, no invented verticals.
      solTagEcom: "E-commerce template",
      solTagRealtor: "Real-estate template",
      solTagPro: "Professional-services template",
      solTagAppt: "Appointments template",

      // ── Comparison vs global platforms (category-level, honest) ────
      cmpEyebrow: "The comparison",
      cmpTitle: "Wasil vs global platforms",
      cmpSub:
        "Global platforms are strong — but none was built Saudi-first. Wasil was, from day one. Comparison is category-level, based on what those platforms publish on their own sites.",
      cmpColWasil: "Wasil",
      cmpColOthers: "Typical global platforms",
      cmpRow1Label: "Language",
      cmpRow1Wasil: "Arabic-first: replies in warm Saudi dialect, native RTL UI end to end",
      cmpRow1Others: "Arabic is often a generic translation layer inside a language list",
      cmpRow2Label: "Pricing",
      cmpRow2Wasil: "Flat monthly subscription in SAR — no credit meters, no hidden fees",
      cmpRow2Others: "USD credits with auto-recharge and add-on fees (branding, storage…)",
      cmpRow3Label: "Channels",
      cmpRow3Wasil: "Your website + WhatsApp from day one",
      cmpRow3Others: "Extra channels unlocked on higher tiers or paid add-ons",
      cmpRow4Label: "Your team + AI",
      cmpRow4Wasil: "Shared inbox: AI and humans in the same conversation with instant handoff",
      cmpRow4Others: "The shared inbox is often gated to mid and top tiers",
      cmpRow5Label: "Try before paying",
      cmpRow5Wasil: "Chat with a real agent on this page right now — before any signup",
      cmpRow5Others: "The demo usually sits behind a signup form or a sales call",
      cmpRow6Label: "Setup",
      cmpRow6Wasil: "5 minutes, no code, no onboarding calls",
      cmpRow6Others: "Rollouts often need setup calls or a consultant",
      // Real column header for the capability list — see the AR twin above.
      cmpCapabilityHeader: "Capability",
      cmpSummary: "{count} of {count} capabilities included",

      // ── Capabilities band (verified platform facts) ───────────────
      capChannelsTitle: "Channels and capabilities that work today",
      capChannelsSub: "Everything below ships in the product — no waitlists, no future promises.",
      capWidget: "Website widget",
      capWhatsapp: "WhatsApp Cloud API",
      capApi: "Public API + Webhooks",
      capAppts: "Appointment requests",
      capActions: "Custom API actions",
      capHandoff: "Instant human handoff",
      capSecurityTitle: "Enterprise-grade security",
      capSecuritySub: "Fundamentals that protect your business data and your customers' data.",
      capIsolation: "Full per-business data isolation",
      capRoles: "Roles and fine-grained permissions",
      capAudit: "Audit log",
      cap2fa: "Two-factor authentication (2FA)",
      // Capabilities section heading — the band previously jumped straight to
      // the two card h3s with no h2 in the document outline.
      capsEyebrow: "Platform",
      capsTitle: "Channels and security, ready from day one",
      capsSub: "Customer channels, business data protection, and team controls — enabled by default on every plan.",

      // ── Showcase / integrations (absorbs the capabilities band) ────
      showEyebrow: "Channels & integrations",
      showTitle: "Connects to your site, WhatsApp, and your team",
      showSub: "Everything below ships in the product today — no waitlists, no future promises.",
      // Channel rows — titles reuse capWidget/capApi; only the descriptions
      // are new. WhatsApp copy states the sandbox reality honestly (ISSUE-030).
      showRow1Desc: "One line of code on any site, in your brand colors, working in Arabic and English.",
      showRow2Title: "WhatsApp-ready connection",
      showRow2Desc: "Guided setup via the WhatsApp Business API — currently in sandbox mode until Meta approval completes.",
      showRow3Desc: "API keys and webhooks for events: new lead, human escalation, new appointment.",
      showBilling: "Stripe-ready billing",

      // ── Pricing ────────────────────────────────────────────────────
      priceFree: "Free",
      // fmtSAR already renders the currency ("SAR 449") — the unit adds only the cadence.
      priceUnit: "/ month",
      priceUnitYear: "/ year",
      popularBadge: "Most popular",
      pricingCta: "Get started",
      // Per-plan CTA labels — see the AR twin above.
      planCtaTrial: "Start free",
      planCtaSales: "Contact sales",
      // Billing-cadence toggle — presentational; checkout stays monthly today.
      billingMonthly: "Monthly",
      billingAnnual: "Annual",
      annualNote: "Annual — 2 months free",
      annualCheckoutNote: "Checkout is billed monthly today — the annual figure shown saves 2 months.",
      // First feature row on paid tiers (GROWTH/BUSINESS).
      planEscalation: "Everything in {plan}, plus:",
      pricingNote:
        "Prices are monthly. VAT is shown at checkout. Payments require a Saudi payment provider (coming soon).",
      pricingEnterprise: "Enterprise plan with custom pricing.",
      pricingSelfServe: "Also self-serve from the Billing page inside the app",
      pricingEnterpriseCta: "Talk to us",

      // ── FAQ ────────────────────────────────────────────────────────
      faqQ1: "Does it understand the Saudi dialect?",
      faqA1:
        "It understands formal and common spoken Arabic and replies in your customer's language — test it in the playground to sharpen accuracy.",
      faqQ2: "How does the agent learn about my business?",
      faqA2:
        "Add your website links, Q&A pairs, or paste text — it answers only from your knowledge base and never invents.",
      faqQ3: "Can a human employee take over the conversation?",
      faqA3:
        "Yes — handoff is instant, automated replies pause while the employee is engaged and resume anytime.",
      faqQ4: "How is the cost calculated?",
      faqA4: "A monthly subscription with clear limits; message usage is visible in your dashboard.",
      faqQ5: "Is my data safe?",
      faqA5:
        "Full data isolation per customer, fine-grained permissions, and an audit log — built to Saudi-market security standards.",
      faqQ6: "What does the free trial include?",
      faqA6:
        "14 days with two agents, 100 messages per month, and 5 knowledge sources. When it ends, messages pause until you pick a plan — your data is never lost.",

      // ── Final CTA ──────────────────────────────────────────────────
      finalTitle: "Ready to serve your customers faster?",
      finalSub: "Create your agent today — live on your website and WhatsApp within 5 minutes.",
      finalCta: "Start free now",

      // ── Footer ─────────────────────────────────────────────────────
      footerTagline:
        "A Saudi platform: an AI agent serving your customers in Arabic and English — on your website and WhatsApp.",
      footerProduct: "Product",
      footerResources: "Resources",
      footerPrivacy: "Privacy",
      footerTerms: "Terms of Service",
      footerHelp: "Help",
      footerRights: "Wasil AI — Made in Saudi Arabia",
      footerTop: "Back to top",
      // Real contact used by the pricing enterprise mailto — reused verbatim.
      footerContact: "Contact us",

      // ── TrustStrip (testimonials heading) ─────────────────────────
      trustTitle: "What business owners say about Wasil",
      trustAria: "Customer testimonials",
      trustNote: "Illustrative examples from businesses like those we serve.",
      // Marquee pause control — see the AR twin above.
      trustPause: "Pause quote motion",
      trustPlay: "Play quote motion",

      // ── Legal dialogs (explicit DRAFT) ─────────────────────────────
      legalDraftBadge: "Draft — pending legal review",
      // Dict-driven date — see the AR twin above.
      legalUpdated: "Last updated: November 2025",
      legalTocLabel: "On this page",
      legalPrivacyTitle: "Privacy Policy",
      legalPrivacyBody:
        "This is an initial draft shown for legal review before final publication. We collect only the data needed to run the service: your account details, the knowledge content you upload, and usage data. We use it solely to provide, support, and improve the service, with full isolation of each customer's data, and we never use your customers' data for third-party marketing. Retention, deletion, and processor details will be completed once the final version is approved.",
      legalTermsTitle: "Terms of Service",
      legalTermsBody:
        "This is an initial draft shown for legal review before final publication. Wasil AI provides a platform for creating AI conversation agents that serve your customers; responsibility for the agent's answer accuracy and knowledge content remains with the subscribing business. Usage limits and subscriptions are defined on the pricing page, and the platform may suspend violating accounts. Refund, cancellation, and dispute clauses will be completed once the final version is approved.",
    },
  },
} as const;

// ── TrustStrip quotes ─────────────────────────────────────────────────
// Illustrative persona quotes, disclosed in-product via landing.trustNote
// ("أمثلة توضيحية" — presenting them unlabeled is a compliance risk). Kept
// as a typed bilingual export instead of t() keys: t() resolves strings
// only, and this is the one landing surface whose copy is an array. The
// ar/en structure mirrors the dict contract so parity is mechanical —
// every entry must exist in BOTH locales. Six entries: three repeat too
// visibly inside the 60s marquee loop (ISSUE-089 audit).
export type TrustQuote = {
  quote: { ar: string; en: string };
  name: { ar: string; en: string };
  role: { ar: string; en: string };
};

export const TRUST_QUOTES: TrustQuote[] = [
  {
    quote: {
      ar: "ركّبنا الوكيل في أقل من ساعة — الآن يرد على أسئلة الشحن والمنتجات فورًا، وفريقنا يشتغل على الطلبات بدل الردود المتكررة.",
      en: "We set up the agent in under an hour — it now answers shipping and product questions instantly, and our team focuses on orders instead of repetitive replies.",
    },
    name: { ar: "أبو فهد", en: "Abu Fahad" },
    role: { ar: "صاحب متجر إلكتروني", en: "E-commerce store owner" },
  },
  {
    quote: {
      ar: "أكثر شي عجبني إنه يجاوب بالعربي بشكل طبيعي، ويؤهّل العملاء ويحجز المعاينات مباشرة. طلبات المساء زادت بوضوح.",
      en: "What impressed us most is how naturally it speaks Arabic, qualifies leads, and books viewings on the spot. Evening requests clearly went up.",
    },
    name: { ar: "سعود ع.", en: "Saud O." },
    role: { ar: "مدير عمليات عقارية", en: "Real-estate operations manager" },
  },
  {
    quote: {
      ar: "المرضى يحجزون من الموقع أو الواتساب بدون انتظار، والردود مهذبة وواضحة، والتسليم للموظفة سلس عند التدخل البشري.",
      en: "Patients book from the website or WhatsApp without waiting, replies are polite and clear, and handoff to our staff is seamless.",
    },
    name: { ar: "د. نورة ق.", en: "Dr. Noura Q." },
    role: { ar: "مديرة عيادة", en: "Clinic manager" },
  },
  {
    quote: {
      ar: "الوكيل يرد على العملاء بعد الإغلاق — يسجل الطلبات الخاصة ويحول الحالات المعقدة لموظفينا الصباح التالي.",
      en: "The agent answers customers after closing — it logs special orders and hands complex requests to our staff by the next morning.",
    },
    name: { ar: "أم عبدالله", en: "Umm Abdullah" },
    role: { ar: "مالكة مقهى", en: "Café owner" },
  },
  {
    quote: {
      ar: "أسئلة الشحن المتكررة كانت تستهلك وقت فريقنا — الآن الوكيل يجيب من معرفتنا ويحول الحالات الخاصة فورًا.",
      en: "Repetitive shipping questions used to eat our team's time — the agent now answers from our own knowledge base and escalates special cases instantly.",
    },
    name: { ar: "فهد الدوسري", en: "Fahad Al-Dosari" },
    role: { ar: "منسق شحن", en: "Logistics coordinator" },
  },
  {
    quote: {
      ar: "الاستشارات تُحجز من الموقع مباشرة، والعميل يصله رد فوري بالعربي أو الإنجليزي في أي وقت.",
      en: "Consultations get booked straight from the website, and clients get an instant reply in Arabic or English at any hour.",
    },
    name: { ar: "منى ع.", en: "Mona O." },
    role: { ar: "مديرة مكتب استشارات", en: "Consulting office manager" },
  },
];
