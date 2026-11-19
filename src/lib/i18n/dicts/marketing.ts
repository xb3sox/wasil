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
        "يرد من قاعدة معرفتك، يجمع العملاء المحتملين، يستقبل المواعيد، ويسلّم لفريقك عند الحاجة.",
      ctaStart: "ابدأ مجانًا",
      ctaDemo: "جرّب الوكيل",
      // 5-minute claim scoped to the website-agent workflow (honesty law).
      trustReady: "على موقعك خلال 5 دقائق",
      trustBilingual: "عربي + إنجليزي",
      trustHandoff: "تسليم فوري لموظف بشري",
      trustNoCode: "بدون كود",
      trustPricing: "أسعار بالريال بلا مفاجآت",
      // Maps to the real TRIAL plan (priceSAR 0) — no invented offer.
      trustTrial: "تجربة مجانية",
      // Structurally true (A1-14): the signup form has no card fields and
      // billing is sandbox-only — the strongest verifiable trial trust chip.
      trustNoCard: "بدون بطاقة ائتمانية",

      // ── Hero chat mock ─────────────────────────────────────────────
      chatAgentName: "وكيل واصل",
      chatAgentStatus: "متصل الآن",
      chatAiChip: "وكيل ذكي",
      chatCite: "سياسة الشحن",
      chatLeadBadge: "عميل محتمل جديد",
      chatInputPh: "اكتب رسالتك…",
      chatQ1: "كم سعر شحن الرياض؟",
      // ASCII hyphen in "2-3" (not en-dash): a bare en-dash between digits in an
      // RTL sentence breaks the number run apart — bidi safety.
      chatA1: "شحن الرياض 25 ر.س ويصل خلال 2-3 أيام عمل، والتوصيل مجاني للطلبات فوق 200 ر.س.",
      chatQ2: "حلو، أبغى أطلب 3 قطع لمكتبي",
      chatA2: "تمام! سجّلنا طلبك كعميل محتمل — يتواصل معك مندوبنا اليوم لتأكيد التفاصيل.",
      // WhatsApp is sandboxed until Meta approval — never claim "connected".
      floatWhatsapp: "واتساب · وضع التجربة",
      // U+200E (LRM) keeps "+1" a single LTR run: without it the bare sign
      // detaches and renders as "1+" next to the Arabic text.
      floatLead: "عميل محتمل جديد \u200E+1",
      chatAria: "محادثة تجريبية توضح كيف يخدم وكيل واصل عملاءك",
      // Mock micro-typography (landing craft pass): timestamps + the URL
      // pill inside the hero chat chrome. Display-only strings.
      heroTimeA: "10:24 م",
      heroTimeB: "10:26 م",
      heroUrlPill: "yourstore.sa",

      // ── Hero echo layers (WhatsApp thread + console toast) ────────
      heroEchoWaQ: "وصلني تأكيد الطلب؟",
      heroEchoWaA: "أكيد! طلبك رقم 1042 قيد التجهيز — يوصلك غدًا.",
      heroEchoToast: "موعد جديد — غدًا 4:30 م",

      // ── Facts band (product capabilities — not traction claims) ────
      fact1Value: "5 دقائق",
      fact1Label: "لإطلاق وكيلك على موقعك",
      fact2Value: "24/7",
      fact2Label: "رد فوري على عملائك",
      fact3Value: "عربي + إنجليزي",
      // Native VSO word order (A1-06) — was an EN calque ("بلغة عميلك يرد").
      fact3Label: "يرد بلغة عميلك",
      fact4Value: "1 نقرة",
      fact4Label: "تسليم لموظف بشري",

      // ── Sections shared ────────────────────────────────────────────
      featuresEyebrow: "لماذا واصل",
      featuresTitle: "مميزات تخدم أعمالك",
      howEyebrow: "كيف يعمل",
      howTitle: "من الصفر إلى وكيل يعمل",
      solutionsEyebrow: "الحلول",
      solutionsTitle: "وكيل واحد يخدم مجالك",
      pricingEyebrow: "الأسعار",
      pricingTitle: "خطط واضحة تنمو مع نشاطك",
      faqEyebrow: "الأسئلة الشائعة",
      faqTitle: "كل ما تود معرفته قبل ما تبدأ",
      faqSub: "لم تجد إجابتك؟",

      // ── Features (differentiators) ─────────────────────────────────
      feature1Title: "ذكاء عربي أصلي",
      feature1Desc: "فصحى واضحة بلمسة سعودية، وواجهة عربية أصلية.",
      feature2Title: "نتائج أعمال لا مجرد محادثات",
      feature2Desc: "كل محادثة تنتهي بنتيجة: عميل محتمل، موعد، أو حل.",
      feature3Title: "إنشاء بدون كود",
      feature3Desc: "صف نشاطك بجملة — وانتهى.",
      feature4Title: "إجراءات بضوابط آمنة",
      feature4Desc: "يجمع البيانات ويستقبل المواعيد ضمن صلاحياتك — لا أكثر.",
      feature5Title: "تعاون إنسان + ذكاء",
      feature5Desc: "صندوق وارد مشترك — تسليم سلس دون إزعاج العميل.",
      feature6Title: "شفافية كاملة",
      feature6Desc: "استهلاكك وتكاليفك وأداء وكيلك — واضحة دائمًا.",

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
      // Bento mini-visual labels (visual-owned keys — the six feature tiles
      // now demonstrate instead of describe). Rendered inside static mocks.
      bentoSegAr: "عربي",
      bentoSegEn: "EN",
      bentoLangAria: "تبديل لغة الوكيل — توضيحي",
      bentoSrcWeb: "رابط موقع",
      bentoSrcQa: "أسئلة وأجوبة ×12",
      bentoSrcText: "نص مباشر",
      bentoSrcAdd: "أضف مصدرًا",
      bentoPermAppts: "استقبال طلبات المواعيد",
      bentoPermLead: "جمع بيانات العميل",
      bentoPermMktg: "رسائل تسويقية",
      bentoPermAria: "صلاحيات الوكيل — توضيحي",
      bentoBotTag: "الوكيل الذكي",
      bentoHumanTag: "موظفك",
      bentoPaused: "الذكاء متوقف مؤقتًا",
      bentoUsageLabel: "رسائل هذا الشهر",
      bentoUsageOf: "من {n}",
      bentoBillChip: "فاتورة واضحة",

      // ── How it works ───────────────────────────────────────────────
      howStep1Title: "أنشئ وكيلك",
      howStep1Desc: "اسم نشاطك وهدفه في جملة واحدة.",
      howStep2Title: "علّمه أعمالك",
      howStep2Desc: "روابطك أو أسئلة وأجوبة أو نص — يتعلم منها ويرد.",
      howStep3Title: "جرّبه قبل النشر",
      howStep3Desc: "ساحة تجربة فورية — تأكد من إجاباته قبل عملائك.",
      howStep4Title: "انشره على قنواتك",
      howStep4Desc: "سطر كود واحد لموقعك، وربط واتساب بخطوات موجّهة.",
      // Inline conversion strip at the end of the mechanism story (the only
      // mid-page ask between hero and comparison — UX-RESEARCH funnel fix).
      howCtaLine: "جهّز وكيلك اليوم — بلا اجتماعات تهيئة.",

      // ── How-it-works product mock (wizard + playground) ──────────
      howMockBadge: "معالج إنشاء الوكيل",
      howMockStep: "الخطوة 3 من 4 — التجربة",
      howMockNameLabel: "اسم النشاط",
      howMockNameValue: "متجر الريف للتجهيزات",
      howMockGoalLabel: "هدف الوكيل",
      howMockGoalValue: "الرد على العملاء وجدولة الطلبات",
      howMockPubState: "جاهز للنشر",
      howMockPlayQ: "وش سياسة الاسترجاع؟",
      howMockPlayA: "استرجاع خلال 14 يوم بغلافه الأصلي — أشرح لك الخطوات؟",

      // ── Solutions ──────────────────────────────────────────────────
      solEcomTitle: "التجارة الإلكترونية",
      solEcomDesc: "أسئلة الشحن والإرجاع + التقاط الطلبات.",
      solRealtorTitle: "العقارات",
      solRealtorDesc: "تأهيل العملاء وجدولة معاينات.",
      solProTitle: "الخدمات المهنية",
      solProDesc: "رد فوري على الاستفسارات وحجز الاستشارات.",
      solApptTitle: "المواعيد والحجوزات",
      solApptDesc: "عيادات وصالونات — طلبات مواعيد تصل فريقك.",
      // Mini chat scenario kept for the e-commerce card only (visual pass:
      // the other three verticals now carry distinct product mocks — listing
      // card, lead card, booking confirmation — instead of more chat
      // bubbles; the bubble motif stays scarce by law).
      solEcomQ: "القميص متوفر بمقاس L؟ وكم مدة التوصيل؟",
      solEcomA: "متوفر! التوصيل 2-3 أيام و25 ر.س — تحب أكمّل طلبك؟",
      // Storefront mock labels — sample-grade scenario content (same
      // honesty class as the Q/A pairs they replaced; not live data).
      solListPrice: "1,950,000 ر.س",
      solListRooms: "4 غرف",
      solListArea: "حي الياسمين",
      solListView: "احجز معاينة",
      solLeadName: "خالد ع.",
      // Rendered dir="ltr" by the component (phone run inside RTL copy).
      solLeadPhone: "+966 55 ••• 1234",
      solApptWhen: "غدًا · 4:30 م",
      solApptDoc: "مع د. سارة",
      // Outcome chips — the deterministic action each vertical lands.
      solOutEcom: "التقطت طلبًا محتملًا",
      solOutRealtor: "جدولت معاينة",
      solOutPro: "حجزت استشارة",
      solOutAppt: "أكدت موعدًا",
      // Template tags map to the REAL agent wizard templates
      // (src/lib/agent-templates.ts) — honest naming, no invented verticals.
      solTagEcom: "قالب التجارة الإلكترونية",
      solTagRealtor: "قالب العقارات",
      solTagPro: "قالب الخدمات المهنية",
      solTagAppt: "قالب المواعيد والحجوزات",

      // ── Comparison vs global platforms (category-level, honest) ────
      cmpEyebrow: "المقارنة",
      cmpTitle: "واصل مقابل المنصات العالمية",
      cmpSub: "مقارنة عامة وفق ما تعلنه المنصات العالمية.",
      cmpColWasil: "واصل",
      cmpColOthers: "منصات عالمية شائعة",
      cmpRow1Label: "اللغة",
      cmpRow2Label: "التسعير",
      cmpRow3Label: "القنوات",
      cmpRow4Label: "فريقك مع الذكاء",
      cmpRow5Label: "التجربة قبل الاشتراك",
      cmpRow6Label: "الإعداد",
      // Short-phrase cells for the split scorecard (visual pass): the rich/
      // muted panel contrast carries the argument, so each cell shrinks to
      // an icon + phrase; the labels above ride along as sr-only row names
      // for screen readers.
      cmpS1W: "عربي أولًا · RTL أصلي",
      cmpS1O: "طبقة ترجمة عامة",
      cmpS2W: "اشتراك شهري بالريال",
      cmpS2O: "رصيد دولار ورسوم إضافية",
      cmpS3W: "الموقع اليوم + واتساب (تجربة)",
      cmpS3O: "قنوات خلف خطط أعلى",
      cmpS4W: "صندوق مشترك من أول خطة",
      cmpS4O: "مقفول بالخطط الوسطى",
      cmpS5W: "جرّبه فوق، قبل التسجيل",
      cmpS5O: "عرض خلف نموذج أو اجتماع",
      cmpS6W: "إعداد ذاتي في دقائق",
      cmpS6O: "اجتماعات إعداد ومستشار",
      // Summary strip under the scorecard — honest close (A1-27).
      cmpSummary: "كل ما سبق متحقق في واصل اليوم.",
      // Varied late-funnel CTA (A1-28) — the page said "ابدأ مجانًا" 5×.
      cmpCta: "جرّب واصل مجانًا",

      // ── Capabilities (verified platform facts — used by Showcase) ─
      capWidget: "ويدجت الموقع",
      capApi: "API عام + Webhooks",
      capAppts: "طلبات المواعيد",
      capHandoff: "تسليم بشري فوري",
      capSecurityTitle: "أمان بمستوى المؤسسات",
      capIsolation: "عزل كامل لبيانات كل نشاط",
      capRoles: "أدوار وصلاحيات دقيقة",
      capAudit: "سجل تدقيق",
      cap2fa: "تحقق بخطوتين (2FA)",

      // ── Showcase / integrations (absorbs the capabilities band) ────
      showEyebrow: "التكاملات والقنوات",
      showTitle: "يتصل بموقعك وواتساب وفريقك",
      // Channel rows — titles reuse capWidget/capApi; only the descriptions
      // are new. WhatsApp copy states the sandbox reality honestly (ISSUE-030).
      showRow1Desc: "على أي موقع، بألوان علامتك.",
      showRow2Title: "واتساب جاهز للربط",
      showRow2Desc: "عبر WhatsApp Business API — في وضع التجربة حتى اعتماد ميتا.",
      showRow3Desc: "مفاتيح API وويب هوك: عميل محتمل، تسليم، موعد.",
      // Payments status (A1-03): ONE canonical sentence — must not disagree
      // with pricingNote ("الدفع يتطلب مزود مدفوعات سعودي (قريبًا)").
      showBilling: "فوترة عبر Stripe — الدفع الفعلي قريبًا",

      // ── Showcase mock samples (unique — never reused elsewhere) ──
      showWaQ: "متى يوصل الطلب رقم 1042؟",
      showWaA: "قيد التجهيز — يوصلك غدًا.",
      showWidgetQ: "تقبلون مدى؟",
      showWidgetA: "نعم — مدى وآبل باي وتحويل بنكي. أكمل طلبك؟",

      // ── Pricing ────────────────────────────────────────────────────
      priceFree: "مجانًا",
      // fmtSAR already renders the currency ("449 ر.س") — the unit adds only the cadence.
      priceUnit: "/ شهريًا",
      popularBadge: "الأكثر اختيارًا",
      pricingCta: "ابدأ الآن",
      // Per-plan CTA labels (WAVE-F): TRIAL opens the free plan; BUSINESS is
      // the sales path.
      planCtaTrial: "ابدأ مجانًا",
      planCtaSales: "تواصل مع المبيعات",
      // Quota strip labels (visual pass) — values render from PLANS, never
      // hardcoded here (honesty: the strip must track plans.ts).
      planQAgents: "وكلاء",
      planQMsgs: "رسالة/شهر",
      planQSources: "مصادر معرفة",
      planQMembers: "أعضاء",
      // Static annual line (A1-04): the billing-cadence toggle was
      // presentational-only (re-priced the cards while CTAs still subscribed
      // monthly) — a control that visibly changes prices but changes nothing
      // real reads as a dark pattern. The honest annual offer stays visible;
      // the contact path is the enterprise mailto (pricingEnterpriseCta).
      annualLine: "الخطة السنوية: شهران مجانًا",
      // First feature row on paid tiers (GROWTH/BUSINESS).
      planEscalation: "كل ما في {plan}، بالإضافة إلى:",
      pricingNote:
        "الأسعار شهريًا. تُعرض ضريبة القيمة المضافة عند الدفع. الدفع يتطلب مزود مدفوعات سعودي (قريبًا).",
      pricingEnterprise: "الخطة المؤسسية بتسعير مخصص.",
      // Honesty law (QA S6): managing plans in-app is true today; PAID
      // activation is not available server-side yet — no promise of it here.
      pricingSelfServe: "أدِر خطتك من صفحة الفوترة",
      pricingEnterpriseCta: "تواصل معنا",

      // ── FAQ ────────────────────────────────────────────────────────
      faqQ1: "هل يفهم اللهجة السعودية؟",
      faqA1: "يفهم الفصحى والعربية الشائعة، ويرد بلغة عميلك.",
      faqQ2: "كيف يتعلم الوكيل عن أعمالي؟",
      faqA2: "أضف روابطك أو أسئلة وأجوبة أو نصًا — يجيب منها فقط، ولا يخترع.",
      faqQ3: "هل يستطيع موظف بشري تولي المحادثة؟",
      faqA3: "نعم — التسليم فوري، وتتوقف الردود الآلية أثناء تدخل الموظف.",
      faqQ4: "كيف تُحسب التكلفة؟",
      faqA4: "اشتراك شهري بحدود واضحة، واستهلاك الرسائل ظاهر في لوحتك.",
      faqQ5: "هل بياناتي آمنة؟",
      faqA5: "عزل كامل لبيانات كل عميل، وصلاحيات دقيقة، وسجل تدقيق.",
      faqQ6: "ماذا تشمل التجربة المجانية؟",
      faqA6: "‏14 يومًا، وكيلان، و100 رسالة شهريًا، و5 مصادر معرفة — بعدها تتوقف الرسائل حتى تختار خطة، وبياناتك لا تُفقد.",

      // ── Final CTA ──────────────────────────────────────────────────
      finalTitle: "جاهز تخدم عملائك أسرع؟",
      // The closing exchange (visual pass) replaces the old sub — the
      // visitor's reply IS the CTA.
      finalChatQ: "متى أقدر أطلق وكيلي؟",
      finalChatA: "الآن — خلال 5 دقائق على موقعك",
      finalYours: "الرسالة التالية لك",
      finalCta: "أنشئ وكيلك الآن",

      // ── Footer ─────────────────────────────────────────────────────
      footerTagline: "وكيل ذكي يخدم عملاءك بالعربية والإنجليزية.",
      footerProduct: "المنتج",
      footerResources: "الموارد",
      footerPrivacy: "الخصوصية",
      footerTerms: "الشروط والأحكام",
      footerHelp: "المساعدة",
      footerRights: "واصل AI — صُنع في السعودية",
      footerTop: "العودة للأعلى",
      // Real contact used by the pricing enterprise mailto — reused verbatim.
      footerContact: "تواصل معنا",

      // ── Testimonials (mid-page proof) ─────────────────────────────
      testiEyebrow: "أمثلة",
      testiTitle: "كيف يخدم الوكيل أعمالًا مثل عملك",
      // Disclosure for the illustrative persona quotes (honesty law).
      trustNote: "أمثلة توضيحية لأعمال مماثلة تستخدم وكلاء محادثة.",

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

      // ── SERP/share metadata (layout.tsx + secondary pages) ────────
      // Single source of truth (A1-19/A1-23): layout.tsx imports these
      // instead of hand-mirroring the hero copy — the mirror had already
      // drifted (brand ×2, plural/singular mismatch).
      metaTitle: "واصل AI | موظف ذكي يخدم عملاءك 24/7",
      metaDescription:
        "منصة سعودية أولًا: وكيل ذكي يرد على عملائك، يجمع المحتملين، ويستقبل المواعيد — على موقعك.",
      metaPrivacyTitle: "سياسة الخصوصية — واصل AI",
      metaPrivacyDesc: "كيف تجمع واصل AI بياناتك وتستخدمها وتحميها — مسودة قيد المراجعة القانونية.",
      metaTermsTitle: "الشروط والأحكام — واصل AI",
      metaTermsDesc: "شروط استخدام منصة واصل AI وحدود الخدمة — مسودة قيد المراجعة القانونية.",
      metaHelpTitle: "مركز المساعدة — واصل AI",
      metaHelpDesc: "دليل استخدام واصل: إنشاء الوكلاء، مصادر المعرفة، القنوات، والفوترة.",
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
        "Answers from your knowledge, captures leads, takes appointments, hands off to your team.",
      ctaStart: "Start free",
      ctaDemo: "Try the agent",
      // 5-minute claim scoped to the website-agent workflow (honesty law).
      trustReady: "On your site in 5 minutes",
      trustBilingual: "Arabic + English",
      trustHandoff: "Instant human handoff",
      trustNoCode: "No code",
      trustPricing: "Transparent SAR pricing",
      // Maps to the real TRIAL plan (priceSAR 0) — no invented offer.
      trustTrial: "Free trial",
      // Structurally true (A1-14) — see the AR twin above.
      trustNoCard: "No credit card required",

      // ── Hero chat mock ─────────────────────────────────────────────
      chatAgentName: "Wasil Agent",
      chatAgentStatus: "Online",
      chatAiChip: "AI agent",
      chatCite: "Shipping policy",
      chatLeadBadge: "New lead captured",
      chatInputPh: "Type a message…",
      chatQ1: "How much is shipping to Riyadh?",
      chatA1: "Shipping to Riyadh is SAR 25 and arrives in 2–3 business days — free delivery on orders over SAR 200.",
      chatQ2: "Nice, I'd like to order 3 pieces for my office",
      chatA2: "Done! I've logged your request as a lead — our rep will contact you today to confirm the details.",
      // WhatsApp is sandboxed until Meta approval — never claim "connected".
      floatWhatsapp: "WhatsApp · sandbox",
      floatLead: "New lead +1",
      chatAria: "Demo conversation showing how a Wasil agent serves customers",
      // Mock micro-typography — see the AR twin above.
      heroTimeA: "10:24 PM",
      heroTimeB: "10:26 PM",
      heroUrlPill: "yourstore.sa",

      // ── Hero echo layers (WhatsApp thread + console toast) ────────
      heroEchoWaQ: "Did my order go through?",
      heroEchoWaA: "Yes! Order 1042 is being prepared — it arrives tomorrow.",
      heroEchoToast: "New appointment — tomorrow 4:30 PM",

      // ── Facts band ─────────────────────────────────────────────────
      fact1Value: "5 minutes",
      fact1Label: "to launch your website agent",
      fact2Value: "24/7",
      fact2Label: "instant customer replies",
      fact3Value: "AR/EN",
      fact3Label: "in your customer's language",
      fact4Value: "1 click",
      fact4Label: "human handoff",

      // ── Sections shared ────────────────────────────────────────────
      featuresEyebrow: "Why Wasil",
      featuresTitle: "Features that run your business",
      howEyebrow: "How it works",
      howTitle: "From zero to a working agent",
      solutionsEyebrow: "Solutions",
      solutionsTitle: "One agent that serves your industry",
      pricingEyebrow: "Pricing",
      pricingTitle: "Clear plans that grow with your business",
      faqEyebrow: "FAQ",
      faqTitle: "Everything you want to know before you start",
      faqSub: "Didn't find your answer?",

      // ── Features ───────────────────────────────────────────────────
      feature1Title: "Native Arabic intelligence",
      feature1Desc: "Formal Arabic with a Saudi tone, in a native RTL UI.",
      feature2Title: "Business outcomes, not just conversations",
      feature2Desc: "Every conversation ends in a lead, an appointment, or a resolution.",
      feature3Title: "No-code setup",
      feature3Desc: "Describe your business in one sentence — done.",
      feature4Title: "Actions with safe guardrails",
      feature4Desc: "Collects data and takes appointments only within permissions you set.",
      feature5Title: "Human + AI teamwork",
      feature5Desc: "A shared inbox — smooth handoff, without disturbing the customer.",
      feature6Title: "Full transparency",
      feature6Desc: "Your usage, costs, and agent performance — always visible.",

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
      bentoArReply: "We deliver to Dammam in 2–3 business days — shipping is SAR 25. Want me to log your order?",
      // Bento mini-visual labels — see the AR twin above.
      bentoSegAr: "Arabic",
      bentoSegEn: "EN",
      bentoLangAria: "Agent language toggle — illustrative",
      bentoSrcWeb: "Website link",
      bentoSrcQa: "Q&A ×12",
      bentoSrcText: "Pasted text",
      bentoSrcAdd: "Add source",
      bentoPermAppts: "Receive appointment requests",
      bentoPermLead: "Collect lead details",
      bentoPermMktg: "Marketing messages",
      bentoPermAria: "Agent permissions — illustrative",
      bentoBotTag: "AI agent",
      bentoHumanTag: "Your teammate",
      bentoPaused: "AI paused",
      bentoUsageLabel: "Messages this month",
      bentoUsageOf: "of {n}",
      bentoBillChip: "Clear invoice",

      // ── How it works ───────────────────────────────────────────────
      howStep1Title: "Create your agent",
      howStep1Desc: "Your business name and goal — one sentence.",
      howStep2Title: "Teach it your business",
      howStep2Desc: "Your links, Q&A pairs, or text — it learns and answers.",
      howStep3Title: "Test before publishing",
      howStep3Desc: "An instant playground — verify answers before customers do.",
      howStep4Title: "Publish to your channels",
      howStep4Desc: "One line of code for your website, and guided steps to connect WhatsApp.",
      // Inline conversion strip at the end of the mechanism story (the only
      // mid-page ask between hero and comparison — UX-RESEARCH funnel fix).
      howCtaLine: "Set up your agent today — no onboarding meetings.",

      // ── How-it-works product mock (wizard + playground) ──────────
      howMockBadge: "Agent builder",
      howMockStep: "Step 3 of 4 — testing",
      howMockNameLabel: "Business name",
      howMockNameValue: "Al Reef Supplies Store",
      howMockGoalLabel: "Agent goal",
      howMockGoalValue: "Answer customers and schedule orders",
      howMockPubState: "Ready to publish",
      howMockPlayQ: "What's your return policy?",
      howMockPlayA: "Returns within 14 days in original packaging — want me to walk you through it?",

      // ── Solutions ──────────────────────────────────────────────────
      solEcomTitle: "E-commerce",
      solEcomDesc: "Shipping and returns questions + order capture.",
      solRealtorTitle: "Real estate",
      solRealtorDesc: "Qualifies leads and schedules property viewings.",
      solProTitle: "Professional services",
      solProDesc: "Instant answers to inquiries and consultation bookings.",
      solApptTitle: "Appointments & bookings",
      solApptDesc: "Clinics and salons — appointment requests reach your team.",
      // Mini chat scenario — e-commerce card only; see the AR twin above.
      solEcomQ: "Is the shirt available in size L? How long is delivery?",
      solEcomA: "Yes! Delivery in 2–3 days for SAR 25 — shall I complete your order?",
      // Storefront mock labels — see the AR twin above.
      solListPrice: "SAR 1,950,000",
      solListRooms: "4 bedrooms",
      solListArea: "Al Yasmin",
      solListView: "Book a viewing",
      solLeadName: "Khaled A.",
      solLeadPhone: "+966 55 ••• 1234",
      solApptWhen: "Tomorrow · 4:30 PM",
      solApptDoc: "with Dr. Sara",
      // Outcome chips — see the AR twin above.
      solOutEcom: "Lead captured",
      solOutRealtor: "Viewing scheduled",
      solOutPro: "Consultation booked",
      solOutAppt: "Appointment confirmed",
      // Template tags map to the REAL agent wizard templates
      // (src/lib/agent-templates.ts) — honest naming, no invented verticals.
      solTagEcom: "E-commerce template",
      solTagRealtor: "Real-estate template",
      solTagPro: "Professional-services template",
      solTagAppt: "Appointments template",

      // ── Comparison vs global platforms (category-level, honest) ────
      cmpEyebrow: "The comparison",
      cmpTitle: "Wasil vs global platforms",
      cmpSub: "Based on what global platforms themselves publish.",
      cmpColWasil: "Wasil",
      cmpColOthers: "Typical global platforms",
      cmpRow1Label: "Language",
      cmpRow2Label: "Pricing",
      cmpRow3Label: "Channels",
      cmpRow4Label: "Your team + AI",
      cmpRow5Label: "Try before paying",
      cmpRow6Label: "Setup",
      // Short-phrase cells for the split scorecard — see the AR twin above.
      cmpS1W: "Arabic-first · native RTL",
      cmpS1O: "Generic translation layer",
      cmpS2W: "Flat monthly SAR",
      cmpS2O: "USD credits + add-on fees",
      cmpS3W: "Website today + WhatsApp (sandbox)",
      cmpS3O: "Channels gated to higher tiers",
      cmpS4W: "Shared inbox from day one",
      cmpS4O: "Locked behind mid tiers",
      cmpS5W: "Try it above — pre-signup",
      cmpS5O: "Demo behind a form or call",
      cmpS6W: "Self-serve in minutes",
      cmpS6O: "Setup calls & consultants",
      // Summary strip under the scorecard — honest close (A1-27).
      cmpSummary: "Everything above ships in Wasil today.",
      // Varied late-funnel CTA (A1-28) — see the AR twin above.
      cmpCta: "Try Wasil free",

      // ── Capabilities (verified platform facts — used by Showcase) ─
      capWidget: "Website widget",
      capApi: "Public API + Webhooks",
      capAppts: "Appointment requests",
      capHandoff: "Instant human handoff",
      capSecurityTitle: "Enterprise-grade security",
      capIsolation: "Full per-business data isolation",
      capRoles: "Roles and fine-grained permissions",
      capAudit: "Audit log",
      cap2fa: "Two-factor authentication (2FA)",

      // ── Showcase / integrations (absorbs the capabilities band) ────
      showEyebrow: "Channels & integrations",
      showTitle: "Connects to your site, WhatsApp, and your team",
      // Channel rows — titles reuse capWidget/capApi; only the descriptions
      // are new. WhatsApp copy states the sandbox reality honestly (ISSUE-030).
      showRow1Desc: "Any site, in your brand colors.",
      showRow2Title: "WhatsApp-ready connection",
      showRow2Desc: "Via the WhatsApp Business API — sandbox until Meta approval.",
      showRow3Desc: "API keys and webhooks: new lead, handoff, appointment.",
      // Payments status (A1-03) — must agree with pricingNote; see the AR twin.
      showBilling: "Billing on Stripe — live payments coming soon",

      // ── Showcase mock samples (unique — never reused elsewhere) ──
      showWaQ: "When does order 1042 arrive?",
      showWaA: "It's being prepared — arriving tomorrow.",
      showWidgetQ: "Do you accept mada?",
      showWidgetA: "Yes — mada, Apple Pay, and bank transfer. Shall I complete your order?",

      // ── Pricing ────────────────────────────────────────────────────
      priceFree: "Free",
      // fmtSAR already renders the currency ("SAR 449") — the unit adds only the cadence.
      priceUnit: "/ month",
      popularBadge: "Most popular",
      pricingCta: "Get started",
      // Per-plan CTA labels — see the AR twin above.
      planCtaTrial: "Start free",
      planCtaSales: "Contact sales",
      // Quota strip labels — see the AR twin above.
      planQAgents: "agents",
      planQMsgs: "msgs/mo",
      planQSources: "sources",
      planQMembers: "members",
      // Static annual line (A1-04) — see the AR twin above.
      annualLine: "Annual plan: 2 months free",
      // First feature row on paid tiers (GROWTH/BUSINESS).
      planEscalation: "Everything in {plan}, plus:",
      pricingNote:
        "Prices are monthly. VAT is shown at checkout. Payments require a Saudi payment provider (coming soon).",
      pricingEnterprise: "Enterprise plan with custom pricing.",
      // Honesty law (QA S6) — see the AR twin above: managing plans in-app is
      // true; paid activation is NOT promised.
      pricingSelfServe: "Manage your plan from the Billing page.",
      pricingEnterpriseCta: "Talk to us",

      // ── FAQ ────────────────────────────────────────────────────────
      faqQ1: "Does it understand the Saudi dialect?",
      faqA1: "It understands formal and everyday Arabic, replying in your customer's language.",
      faqQ2: "How does the agent learn about my business?",
      faqA2: "Add your links, Q&A, or text — it answers only from them, never invents.",
      faqQ3: "Can a human employee take over the conversation?",
      faqA3: "Yes — handoff is instant; automated replies pause while your employee steps in.",
      faqQ4: "How is the cost calculated?",
      faqA4: "A monthly subscription with clear limits; message usage is visible in your dashboard.",
      faqQ5: "Is my data safe?",
      faqA5: "Full per-customer data isolation, fine-grained permissions, and an audit log.",
      faqQ6: "What does the free trial include?",
      faqA6: "14 days, two agents, 100 messages a month, 5 knowledge sources. After that, messages pause until you choose a plan — your data is never lost.",

      // ── Final CTA ──────────────────────────────────────────────────
      finalTitle: "Ready to serve your customers faster?",
      // The closing exchange — see the AR twin above.
      finalChatQ: "When can I launch my agent?",
      finalChatA: "Now — live on your site in 5 minutes",
      finalYours: "The next message is yours",
      finalCta: "Create your agent now",

      // ── Footer ─────────────────────────────────────────────────────
      footerTagline: "An AI agent serving your customers, in Arabic and English.",
      footerProduct: "Product",
      footerResources: "Resources",
      footerPrivacy: "Privacy",
      footerTerms: "Terms of Service",
      footerHelp: "Help",
      footerRights: "Wasil AI — Made in Saudi Arabia",
      footerTop: "Back to top",
      // Real contact used by the pricing enterprise mailto — reused verbatim.
      footerContact: "Contact us",

      // ── Testimonials (mid-page proof) ─────────────────────────────
      testiEyebrow: "Examples",
      testiTitle: "How the agent serves businesses like yours",
      // Disclosure for the illustrative persona quotes (honesty law) — mirrors
      // the AR twin's claim-free phrasing (A1-05: "on Wasil"/"we serve"
      // asserted a customer base the page cannot back).
      trustNote: "Illustrative examples of similar businesses using AI chat agents.",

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

      // ── SERP/share metadata — see the AR twin above (A1-19/A1-23). ──
      metaTitle: "Wasil AI — Hire an AI employee that serves your customers 24/7",
      metaDescription:
        "Saudi-first platform: an AI agent that answers customers, captures leads, and takes appointments — on your website.",
      metaPrivacyTitle: "Privacy Policy — Wasil AI",
      metaPrivacyDesc: "How Wasil AI collects, uses, and protects your data — draft pending legal review.",
      metaTermsTitle: "Terms of Service — Wasil AI",
      metaTermsDesc: "Terms of using the Wasil AI platform and service limits — draft pending legal review.",
      metaHelpTitle: "Help Center — Wasil AI",
      metaHelpDesc: "Guide to using Wasil: agents, knowledge sources, channels, and billing.",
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
      ar: "صار الوكيل يرد على أسئلة الشحن والمنتجات فورًا — وفريقنا يشتغل على الطلبات.",
      en: "The agent now answers shipping and product questions instantly — our team focuses on orders.",
    },
    name: { ar: "أبو فهد", en: "Abu Fahad" },
    role: { ar: "صاحب متجر إلكتروني", en: "E-commerce store owner" },
  },
  {
    quote: {
      ar: "يجاوب بالعربي بشكل طبيعي، ويؤهّل العملاء ويحجز المعاينات مباشرة.",
      en: "It speaks Arabic naturally, qualifies leads, and books viewings on the spot.",
    },
    name: { ar: "سعود ع.", en: "Saud O." },
    role: { ar: "مدير عمليات عقارية", en: "Real-estate operations manager" },
  },
  {
    quote: {
      ar: "المرضى يحجزون بدون انتظار، والتسليم للموظفة سلس عند الحاجة.",
      en: "Patients book without waiting, and handoff to our staff is seamless.",
    },
    name: { ar: "د. نورة ق.", en: "Dr. Noura Q." },
    role: { ar: "مديرة عيادة", en: "Clinic manager" },
  },
  {
    quote: {
      ar: "يرد على العملاء بعد الإغلاق، ويحوّل الحالات المعقدة لفريقنا الصباح.",
      en: "It answers customers after closing, handing complex cases to our morning team.",
    },
    name: { ar: "أم عبدالله", en: "Umm Abdullah" },
    role: { ar: "مالكة مقهى", en: "Café owner" },
  },
  {
    quote: {
      ar: "أسئلة الشحن المتكررة صارت على الوكيل — وفريقنا للحالات الخاصة.",
      en: "Repetitive shipping questions now go to the agent — our team handles the exceptions.",
    },
    name: { ar: "فهد الدوسري", en: "Fahad Al-Dosari" },
    role: { ar: "منسق شحن", en: "Logistics coordinator" },
  },
  {
    quote: {
      ar: "الاستشارات تُحجز من الموقع مباشرة — والرد فوري في أي وقت.",
      en: "Consultations book straight from the website — with instant replies, any hour.",
    },
    name: { ar: "منى ع.", en: "Mona O." },
    role: { ar: "مديرة مكتب استشارات", en: "Consulting office manager" },
  },
];

// ── Shared FAQ key list ───────────────────────────────────────────────
// The FAQ pairs the landing renders (sections/faq.tsx) AND the FAQPage
// JSON-LD mirrors (lib/server/seo.ts) — one exported list so the schema can
// never drift from the rendered accordion (ISSUE-109: both files used to
// hand-maintain their own copy of this list).
export const FAQ_KEYS = [
  { q: "faqQ1", a: "faqA1" },
  { q: "faqQ2", a: "faqA2" },
  { q: "faqQ3", a: "faqA3" },
  { q: "faqQ4", a: "faqA4" },
  { q: "faqQ5", a: "faqA5" },
  { q: "faqQ6", a: "faqA6" },
] as const;
