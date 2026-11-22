// Marketing landing dictionary — owned by Task 2-a (landing page).
// Arabic-first copy, global-ready tone (Saudi origin, world-bound — the
// product serves any market; sample scenarios keep local color without
// bounding the offer). Full English mirror. All UI strings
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
      navCompare: "المقارنة",
      navPricing: "الأسعار",
      navFaq: "الأسئلة",
      navSignIn: "تسجيل الدخول",
      navStart: "ابدأ مجانًا",
      langBtn: "English",
      a11yLang: "التبديل إلى الإنجليزية",
      a11yMainNav: "تنقل الصفحة الرئيسية",

      // ── Hero ───────────────────────────────────────────────────────
      // ISSUE-127 simplification pass (user mandate): eyebrow = category,
      // H1 = value, sub = the one-paragraph "how". The bilingual claim now
      // lives in the sub (the console mirrors the locale — AR tree shows an
      // Arabic exchange only), so regional identity stays fully retired.
      heroBadge: "واصل · موظفون أذكياء",
      // 3-line law (ISSUE-127): title2 renders as a BLOCK on its own line —
      // the accent lands on the customer-service promise.
      heroTitle1: "موظف ذكي يعمل 24/7",
      heroTitle2: "في خدمة عملائك",
      heroSub:
        "مدرّب على معرفتك ويجيد العربية والإنجليزية — يلتقط العملاء المحتملين، يحجز المواعيد، ويسلّم لفريقك.",
      ctaStart: "ابدأ مجانًا",
      // "مباشرة" signals a REAL live demo (public-demo sandboxed agent),
      // not a video or gated tour — CRO priority (ISSUE-117).
      ctaDemo: "جرّب الوكيل مباشرة",
      // 5-minute claim scoped to the website-agent workflow (honesty law).
      trustReady: "على موقعك خلال 5 دقائق",
      trustBilingual: "عربي + إنجليزي",
      trustNoCode: "بدون برمجة",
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
      // Aligned with the LIVE public-demo agent's knowledge (demo.ts
      // SHIPPING_FAQ: SAR 20 in-city / free over SAR 300) — the mock previews
      // the exact answers "جرّب الوكيل مباشرة" opens (ISSUE-118 coherence).
      chatA1: "شحن الرياض 20 ر.س ويوصلك خلال 24 ساعة — مجاني فوق 300 ر.س.",
      chatQ2: "حسنًا، أريد طلب 3 لمكتبي",
      chatA2: "رائع! سجّلناك كعميل محتمل — مندوبنا يتواصل معك اليوم.",
      // WhatsApp is sandboxed until Meta approval — never claim "connected".
      // ISSUE-118: was "وضع التجربة" — the word تجربة already means free-trial
      // (trustTrial) and playground (howStep3Desc); "قيد الاعتماد" states the
      // actual sandbox status (awaiting Meta approval) with zero ambiguity.
      floatWhatsapp: "واتساب · قيد الاعتماد",
      // U+200E (LRM) keeps "+1" a single LTR run: without it the bare sign
      // detaches and renders as "1+" next to the Arabic text.
      floatLead: "عميل محتمل جديد \u200E+1",
      chatAria: "محادثة تجريبية لوكيل واصل",
      // Mock micro-typography (landing craft pass): timestamps + the URL
      // pill inside the hero chat chrome. Display-only strings.
      heroTimeA: "10:24 م",
      heroTimeB: "10:26 م",
      heroUrlPill: "yourstore.com",

      // ── Hero echo layers (WhatsApp thread + console toast) ────────
      heroEchoWaQ: "وصلني تأكيد الطلب؟",
      heroEchoWaA: "بالتأكيد! طلبك رقم 1042 قيد التجهيز — يوصلك غدًا.",
      heroEchoToast: "موعد جديد — غدًا 4:30 م",

      // ── The Living Console (ISSUE-127 hero instrument) ───────────────
      // Frame a11y + controls.
      consoleAria: "لوحة تشغيل وكيل واصل — عرض حي",
      consoleLiveLabel: "مباشر",
      consolePauseA11y: "إيقاف الحركة مؤقتًا",
      consolePlayA11y: "تشغيل الحركة",
      // Scripted transcript — LOCALE-MIRRORED (user mandate): the AR tree
      // renders the Arabic exchange only (the EN twin carries the English
      // one), grounded in the SAME knowledge the live public-demo agent
      // serves (demo.ts: shipping + returns FAQs), so the script previews
      // answers “جرّب الوكيل مباشرة” will really give (ISSUE-118
      // coherence). Two DIFFERENT knowledge sources — the payments Q&A stays
      // unique to the Showcase mock.
      consoleArQ: "كم رسوم الشحن داخل الرياض؟",
      consoleArA: "شحن الرياض 20 ر.س والتوصيل خلال 24 ساعة — مجانًا فوق 300 ر.س.",
      consoleArCite: "سياسة الشحن",
      consoleEnQ: "Can I return a perfume?",
      consoleEnA: "Within 7 days of delivery, unopened — refund to your payment method in 5-10 business days.",
      consoleEnCite: "Returns policy",
      // Second exchange — the lead-capture follow-up (same locale, user
      // mandate): reuses the retired hero-mock thread copy verbatim.
      consoleArQ2: "حسنًا، أريد طلب 3 لمكتبي",
      consoleArA2: "رائع! سجّلناك كعميل محتمل — مندوبنا يتواصل معك اليوم.",
      consoleEnQ2: "Great — I'll take 3 for my office",
      consoleEnA2: "Done! Logged you as a lead — our rep calls you today.",
      // Transcript tags — tiny language/speaker markers per block.
      consoleTagAr: "عربي",
      consoleTagYou: "أنت",
      consoleTagAgent: "الوكيل",
      // The WORKING input — real messages hit the public-demo session API.
      consoleAskPh: "اسأل الوكيل عن الشحن أو الإرجاع…",
      consoleAskSend: "إرسال",
      // Scripted-vs-real distinction (honesty law): the note lives ON the
      // input so the boundary is unmissable before the first send.
      consoleNoteScript: "المحادثة أعلاه عرض مبرمج — رسائلك تذهب إلى الوكيل الحقيقي.",
      consoleLiveChip: "رد حقيقي",
      consoleErr: "تعذر الاتصال بالوكيل — حاول مجددًا",
      // Session counters (tabular) — localized labels, mono values.
      consoleCountReplies: "ردود",
      consoleCountEvents: "أحداث",
      consoleCountLang: "لغتان",

      // ── Night band (ISSUE-127 — the 24/7 dark room, no geography) ───
      nightTitle: "وكيلك يجيب بينما العالم نائم",
      nightSub: "في الثانية فجرًا أو عصر الجمعة: ردّ فوري من مصادرك، والتقاط للعملاء المحتملين — وفريقك يستلم صباحًا.",
      // Overnight timeline moments (tabular times are code-grammar, dir=ltr).
      nightT1: "سؤال شحن أُجيب من المصدر",
      nightT2: "عميل محتمل التُقطت بياناته",
      nightT3: "موعد صباحي حُجز وتأكد",
      // Honesty law: the timeline is illustrative behavior, not customer data.
      nightNote: "تسلسل توضيحي لسلوك الوكيل على مدار الساعة — وليس بيانات عملاء.",
      nightDialAria: "قرص الساعات — نشاط الوكيل على مدار اليوم",
      nightNow: "الآن",

      // ── Product truth band (ISSUE-127 — replaces persona testimonials) ──
      ptEyebrow: "من المنتج مباشرة",
      ptTitle: "واجهة حقيقية — بلا ممثلين",
      ptA1Title: "إجابة موثّقة بالمصدر",
      // Unique-copy law: the console specimens own shipping (AR) + returns
      // (EN) — this artifact draws on the store-about source instead.
      ptA1Q: "متى دوام المتجر؟",
      ptA1A: "السبت إلى الخميس من 10 صباحًا حتى 11 مساءً، والجمعة من 4 عصرًا.",
      ptA1Cite: "نبذة عن المتجر",
      ptA2Title: "تسليم بشري بنقرة",
      // The real takeover state (bentoPaused grammar, stated as product truth).
      ptA2State: "توقّف الذكاء — موظفك يرد الآن",
      ptA3Title: "تكامل مع أنظمتك",
      ptA3Body: "‏Webhooks لحظية عند كل عميل محتمل وتسليم وموعد — عبر API عام.",
      // Disclosure (honesty law): real UI grammar, sample data, no testimonials.
      ptNote: "واجهات المنتج الحقيقية ببيانات تجريبية — لا شهادات عملاء.",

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
      featuresTitle: "مميزات تخدم نشاطك",
      howEyebrow: "كيف يعمل",
      howTitle: "من الصفر إلى وكيل يعمل",
      solutionsEyebrow: "الحلول",
      solutionsTitle: "وكيل واحد يخدم مجالك",
      pricingEyebrow: "الأسعار",
      pricingTitle: "خطط واضحة تنمو مع نشاطك",
      faqEyebrow: "الأسئلة الشائعة",
      faqTitle: "كل ما تحتاج معرفته قبل أن تبدأ",
      faqSub: "لم تجد إجابتك؟",

      // ── Features (differentiators) ─────────────────────────────────
      feature1Title: "ذكاء عربي أصلي",
      feature2Title: "نتائج، لا مجرد محادثات",
      feature3Title: "إنشاء بدون كود",
      feature4Title: "صلاحيات أنت تحددها",
      feature5Title: "تعاون إنسان + ذكاء",
      feature6Title: "شفافية الاستخدام",

      // ── Features bento showcase ────────────────────────────
      // ASCII hyphen in "2-3": a bare en-dash between digits breaks the RTL number run.
      chartLast7: "آخر 7 أيام",
      // Micro-caption on the sample metric chips (text-3xs, WAVE-F).
      sampleCaption: "بيانات تجريبية",
      metricConvos: "محادثة تم حلها",
      metricLeads: "عميل محتمل",
      metricAppts: "طلب موعد",
      // Language specimens are LOCALE-INVARIANT: the same sentence ships in
      // BOTH trees — they demo the product's bilingual replies, not copy to
      // localize. specTagAr/specTagEn label the two specimen bubbles.
      bentoArReply: "بالتأكيد! 2-3 أيام للدمام والشحن 30 ر.س — أسجّل طلبك؟",
      bentoEnReply: "Certainly! 2-3 days to Dammam, shipping SAR 30 — log your order?",
      specTagAr: "عربي",
      specTagEn: "EN",
      // Bento mini-visual labels (visual-owned keys — the six feature tiles
      // now demonstrate instead of describe). Rendered inside static mocks.
      bentoSegAr: "عربي",
      bentoSegEn: "EN",
      bentoLangAria: "تبديل لغة الوكيل — توضيحي",
      bentoSrcWeb: "رابط موقع",
      bentoSrcQa: "أسئلة وأجوبة ×12",
      bentoSrcText: "نص مباشر",
      bentoSrcAdd: "أضف مصدرًا",
      // Embed mock caption — frames the one-line script as the tile's only
      // "code" (teaching is no-code; deploy is one paste).
      bentoEmbedCaption: "السطر الوحيد الذي ستلصقه",
      bentoPermAppts: "طلبات المواعيد",
      bentoPermLead: "جمع بيانات العميل",
      bentoPermMktg: "رسائل تسويقية",
      bentoPermAria: "صلاحيات الوكيل — توضيحي",
      bentoBotTag: "الوكيل الذكي",
      bentoHumanTag: "موظفك",
      bentoPaused: "الذكاء متوقف مؤقتًا",
      bentoUsageLabel: "رسائل هذا الشهر",
      bentoUsageOf: "من {n}",

      // ── How it works ───────────────────────────────────────────────
      howStep1Title: "أنشئ وكيلك",
      howStep1Desc: "اسم نشاطك وهدفه في جملة واحدة.",
      howStep2Title: "درّبه على نشاطك",
      howStep2Desc: "روابط أو أسئلة وأجوبة أو نص — يجيب منها.",
      howStep3Title: "جرّبه قبل النشر",
      howStep3Desc: "ساحة تجربة فورية — تأكد قبل عملائك.",
      howStep4Title: "انشره على قنواتك",
      howStep4Desc: "سطر كود واحد لموقعك — وواتساب بخطوات موجّهة.",
      // Tour frame (ISSUE-127 P10 film): the region label for the
      // consolidated product film below the rail.
      howFilmAria: "جولة المنتج — أربع خطوات حتى يعمل وكيلك",

      // ── How-it-works product mock (wizard + playground) ──────────
      howMockNameLabel: "اسم النشاط",
      howMockNameValue: "متجر الريف للتجهيزات",
      howMockGoalLabel: "هدف الوكيل",
      howMockGoalValue: "الرد على العملاء وجدولة الطلبات",
      howMockPubState: "جاهز للنشر",
      // Playground verification row (REV-A bubble de-dup): the step-3 mock
      // shows the playground's VALUE — a grounded, cited answer — instead of
      // yet another Q/A bubble pair (chat grammar stays scarce by law).
      howMockVerify: "إجابة مطابقة لمصادرك",

      // ── Solutions ──────────────────────────────────────────────────
      solEcomTitle: "التجارة الإلكترونية",
      solEcomDesc: "أسئلة الشحن والإرجاع، والتقاط الطلبات.",
      solRealtorTitle: "العقارات",
      solRealtorDesc: "فرز العملاء الجادين وجدولة المعاينات.",
      solProTitle: "الخدمات المهنية",
      solProDesc: "رد فوري على الاستفسارات وحجز الاستشارات.",
      solApptTitle: "المواعيد والحجوزات",
      solApptDesc: "عيادات وصالونات — المواعيد تصل فريقك.",
      // Mini chat scenario kept for the e-commerce card only (visual pass:
      // the other three verticals now carry distinct product mocks — listing
      // card, lead card, booking confirmation — instead of more chat
      // bubbles; the bubble motif stays scarce by law).
      solEcomQ: "القميص متوفر بمقاس L؟ وكم مدة التوصيل؟",
      solEcomA: "متوفر! والتوصيل خلال 2-3 أيام — أكمل طلبك؟",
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
      cmpSub: "وفق ما تعلنه المنصات العالمية.",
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
      cmpS2W: "اشتراك شهري بلا رصيد",
      cmpS2O: "رصيد دولار ورسوم إضافية",
      cmpS3W: "الموقع اليوم + واتساب (تجربة)",
      cmpS3O: "قنوات خلف خطط أعلى",
      cmpS4W: "صندوق مشترك من أول خطة",
      cmpS4O: "إعداد أعقد وتكلفة أعلى",
      cmpS5W: "جرّبه فوق، قبل التسجيل",
      cmpS5O: "عرض خلف نموذج أو اجتماع",
      cmpS6W: "إعداد ذاتي بلا اجتماعات",
      cmpS6O: "اجتماعات إعداد ومستشار",
      // Varied late-funnel CTA (A1-28) — the page said "ابدأ مجانًا" 5×.
      cmpCta: "جرّب واصل مجانًا",

      // ── Capabilities (verified platform facts — used by Showcase) ─
      capWidget: "ويدجت الموقع",
      capApi: "API عام + Webhooks",
      capAppts: "طلبات المواعيد",
      capHandoff: "تسليم بشري فوري",
      capSecurityTitle: "أمان مدمج في المنصة",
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
      showRow2Desc: "عبر WhatsApp Business API — بانتظار اعتماد ميتا.",
      showRow3Desc: "مفاتيح API وWebhooks: عملاء، تسليم، مواعيد.",
      // Payments status (A1-03 + ISSUE-117 globalization): ONE canonical
      // sentence — must agree with pricingPayNote ("الدفع الإلكتروني قريبًا").
      // Currency-neutral: the Saudi PSP (mada) plan stays in the app's
      // billing notes, not the marketing surface.
      showBilling: "فوترة عبر Stripe — الدفع الفعلي قريبًا",

      // ── Showcase mock samples (unique — never reused elsewhere) ──
      // Payment-methods Q&A is globally legible (ISSUE-117 globalization:
      // was a mada question — Saudi-market-specific).
      showWidgetQ: "ما طرق الدفع المتاحة؟",
      showWidgetA: "البطاقات والمحافظ الرقمية والتحويل البنكي. أكمل طلبك؟",

      // ── Pricing ────────────────────────────────────────────────────
      // Trial banner (REV-C R2): the grid shows the three PAID tiers; the
      // free trial is one honest banner above them — same facts as faqA6,
      // so the old TRIAL-card/FAQ contradiction is gone.
      pricingTrialHead: "14 يومًا مجانًا — بدون بطاقة، ثم اختر خطتك",
      // ISSUE-118 global clarity: prices ARE SAR (fmtSAR renders ر.س) — one
      // explicit currency line for international visitors instead of a
      // multi-currency system the billing backend can't honor yet.
      pricingCurrencyNote: "الأسعار بالريال السعودي",
      // Billing-cadence toggle (Wave P23): plans.ts defines ONE real price —
      // the monthly priceSAR. The annual figure is DERIVED, never invented:
      // the published annual offer (annualLine: 2 months free) means the year
      // costs 10 monthly bills (monthly × 10). The toggle re-prices from
      // that single source of truth; CTAs/footnotes stay cadence-agnostic.
      billingPeriodLabel: "دورة الفوترة",
      billingMonthly: "شهري",
      billingAnnual: "سنوي",
      // Chip that appears beside the toggle in annual mode — the offer in
      // three words (same fact as annualLine, no percentage invention).
      annualSaveChip: "شهران مجانًا",
      // fmtSAR already renders the currency ("449 ر.س") — the unit adds only the cadence.
      priceUnit: "/ شهريًا",
      priceUnitAnnual: "/ سنويًا",
      // ISSUE-118 CRO honesty: was "الأكثر اختيارًا" — implies customer
      // traction the page admits it doesn't have (trustNote: illustrative
      // examples). "الموصى به" is an editorial pick, not a popularity claim.
      popularBadge: "الموصى به",
      pricingCta: "ابدأ الآن",
      // Per-plan CTA labels (WAVE-F): BUSINESS is the sales path.
      planCtaSales: "تواصل مع المبيعات",
      // Quota strip labels (visual pass) — values render from PLANS, never
      // hardcoded here (honesty: the strip must track plans.ts).
      planQAgents: "وكلاء",
      planQMsgs: "رسالة/شهر",
      planQSources: "مصادر معرفة",
      planQMembers: "أعضاء",
      // Annual offer (A1-04 → Wave P23): the old presentational toggle was
      // removed for reading as a dark pattern; the re-authored one is
      // arithmetic-honest — every annual price it shows derives from the
      // monthly priceSAR in plans.ts × the "2 months free" this line
      // publishes. The line itself stays as the footnote restatement; the
      // contact path is the enterprise mailto (pricingEnterpriseCta).
      annualLine: "الخطة السنوية: شهران مجانًا",
      // First feature row on paid tiers (GROWTH/BUSINESS).
      planEscalation: "كل ما في {plan}، بالإضافة إلى:",
      pricingVatNote: "الضريبة تظهر عند الدفع",
      pricingPayNote: "الدفع الإلكتروني قريبًا",
      pricingEnterprise: "مؤسسات؟ تسعير مخصص.",
      // Honesty law (QA S6): managing plans in-app is true today; PAID
      // activation is not available server-side yet — no promise of it here.
      pricingSelfServe: "أدِر خطتك من صفحة الفوترة",
      pricingEnterpriseCta: "تواصل مع المبيعات",
      // Quiet cross-link to the comparison band (Wave P23): the pricing
      // visitor comparing options jumps straight to the scorecard.
      pricingCompareLink: "قارن بين الخطط",

      // ── FAQ ────────────────────────────────────────────────────────
      faqQ1: "هل يفهم اللهجات العربية؟",
      faqA1: "يفهم الفصحى والعربية الشائعة، ويرد بلغة عميلك.",
      faqQ2: "كيف يتعلم الوكيل عن أعمالي؟",
      faqA2: "أضف روابط أو أسئلة أو نصًا — يجيب منها فقط، ولا يخترع.",
      faqQ3: "هل يستطيع موظف بشري أن يتولى المحادثة؟",
      faqA3: "نعم — التسليم فوري، وتتوقف الردود الآلية عند تدخل موظفك.",
      faqQ4: "كيف تُحسب التكلفة؟",
      faqA4: "اشتراك شهري بحدود واضحة — والاستهلاك ظاهر في لوحتك.",
      faqQ5: "هل بياناتي آمنة؟",
      faqA5: "عزل كامل للبيانات، وصلاحيات دقيقة، وسجل تدقيق.",
      faqQ6: "ماذا تشمل التجربة المجانية؟",
      // ISSUE-118 honesty: dropped "التقاط العملاء والمواعيد من خطة النمو" —
      // lead capture is NOT server-gated by plan (any plan can enable it);
      // stating a Growth start here was an unenforced promise.
      faqA6: "‏14 يومًا، وكيلان، 100 رسالة شهريًا، 5 مصادر معرفة. تتوقف الرسائل بعدها — وبياناتك محفوظة.",

      // ── Final CTA ──────────────────────────────────────────────────
      finalTitle: "جاهز لخدمة عملائك فورًا؟",
      // The closing exchange (visual pass) replaces the old sub — the
      // visitor's reply IS the CTA.
      finalChatQ: "متى أقدر أطلق وكيلي؟",
      finalChatA: "الآن — على موقعك اليوم",
      finalYours: "الرسالة التالية لك",
      finalCta: "أنشئ وكيلك الآن",

      // ── Footer ─────────────────────────────────────────────────────
      footerTagline: "نحوّل محادثات عملائك إلى نتائج.",
      footerProduct: "المنتج",
      footerResources: "الموارد",
      footerPrivacy: "الخصوصية",
      footerTerms: "الشروط والأحكام",
      footerHelp: "المساعدة",
      // ISSUE-127: de-regionalized — the footer states the brand, not a place.
      footerRights: "واصل AI",
      footerTop: "العودة للأعلى",
      // Real contact used by the pricing enterprise mailto — reused verbatim.
      footerContact: "تواصل معنا",

      // ── Testimonials (mid-page proof) ─────────────────────────────
      testiEyebrow: "أمثلة",
      testiTitle: "كيف يخدم نشاطًا مثل نشاطك",
      // Disclosure for the illustrative persona quotes (honesty law).
      trustNote: "أمثلة توضيحية وليست شهادات عملاء.",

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
        "وكيل ذكي يرد على عملائك، يجمع المحتملين، ويحجز المواعيد — على موقعك.",
      metaPrivacyTitle: "سياسة الخصوصية — واصل AI",
      metaPrivacyDesc: "كيف تجمع واصل AI بياناتك وتستخدمها وتحميها — مسودة قيد المراجعة القانونية.",
      metaTermsTitle: "الشروط والأحكام — واصل AI",
      metaTermsDesc: "شروط استخدام منصة واصل AI وحدود الخدمة — مسودة قيد المراجعة القانونية.",
      metaHelpTitle: "مركز المساعدة — واصل AI",
      metaHelpDesc: "دليل واصل: الوكلاء، المصادر، القنوات، الفوترة.",
    },
  },
  en: {
    landing: {
      // ── Header / nav ───────────────────────────────────────────────
      navFeatures: "Features",
      navHow: "How it works",
      navSolutions: "Solutions",
      navCompare: "Compare",
      navPricing: "Pricing",
      navFaq: "FAQ",
      navSignIn: "Sign in",
      navStart: "Start free",
      langBtn: "العربية",
      a11yLang: "Switch to Arabic",
      a11yMainNav: "Landing page navigation",

      // ── Hero ───────────────────────────────────────────────────────
      // ISSUE-127 simplification pass — see the AR twin above.
      heroBadge: "Wasil · AI employees",
      // 3-line law (ISSUE-127): title2 renders as a BLOCK on its own line —
      // the accent lands on the always-on promise (2 lines total at the EN
      // display cap).
      heroTitle1: "Your AI employee",
      heroTitle2: "answers 24/7",
      heroSub:
        "Trained on your knowledge and fluent in Arabic & English — it captures leads, books appointments, and hands off to your team.",
      ctaStart: "Start free",
      // "live" signals a REAL interactive demo (public-demo sandboxed
      // agent), not a video or gated tour — CRO priority (ISSUE-117).
      ctaDemo: "Try the live agent",
      // 5-minute claim scoped to the website-agent workflow (honesty law).
      trustReady: "On your site in 5 minutes",
      trustBilingual: "Arabic + English",
      trustNoCode: "No coding",
      trustTrial: "Free trial",
      // Structurally true (A1-14) — see the AR twin above.
      trustNoCard: "No credit card",

      // ── Hero chat mock ─────────────────────────────────────────────
      chatAgentName: "Wasil Agent",
      chatAgentStatus: "Online",
      chatAiChip: "AI agent",
      chatCite: "Shipping policy",
      chatLeadBadge: "New lead captured",
      chatInputPh: "Type a message…",
      chatQ1: "How much is shipping to Riyadh?",
      chatA1: "Riyadh shipping is SAR 20, delivered within 24 hours — free over SAR 300.",
      chatQ2: "Nice — I'll take 3 for my office",
      chatA2: "Done! Logged as a lead — our rep calls you today.",
      // WhatsApp is sandboxed until Meta approval — never claim "connected".
      floatWhatsapp: "WhatsApp · sandbox",
      floatLead: "New lead +1",
      chatAria: "Demo of a Wasil agent conversation",
      // Mock micro-typography — see the AR twin above.
      heroTimeA: "10:24 PM",
      heroTimeB: "10:26 PM",
      heroUrlPill: "yourstore.com",

      // ── Hero echo layers (WhatsApp thread + console toast) ────────
      heroEchoWaQ: "Did my order go through?",
      heroEchoWaA: "Yes! Order 1042 is being prepared — it arrives tomorrow.",
      heroEchoToast: "New appointment — tomorrow 4:30 PM",

      // ── The Living Console (ISSUE-127 hero instrument) ───────────────
      // See the AR twin above for the full rationale (locale-mirrored
      // specimens, demo-knowledge alignment, scripted/live boundary).
      consoleAria: "Wasil agent console — live display",
      consoleLiveLabel: "Live",
      consolePauseA11y: "Pause motion",
      consolePlayA11y: "Resume motion",
      consoleArQ: "كم رسوم الشحن داخل الرياض؟",
      consoleArA: "شحن الرياض 20 ر.س والتوصيل خلال 24 ساعة — مجانًا فوق 300 ر.س.",
      consoleArCite: "سياسة الشحن",
      consoleEnQ: "Can I return a perfume?",
      consoleEnA: "Within 7 days of delivery, unopened — refund to your payment method in 5-10 business days.",
      consoleEnCite: "Returns policy",
      consoleArQ2: "حسنًا، أريد طلب 3 لمكتبي",
      consoleArA2: "رائع! سجّلناك كعميل محتمل — مندوبنا يتواصل معك اليوم.",
      consoleEnQ2: "Great — I'll take 3 for my office",
      consoleEnA2: "Done! Logged you as a lead — our rep calls you today.",
      consoleTagAr: "عربي",
      consoleTagYou: "You",
      consoleTagAgent: "Agent",
      consoleAskPh: "Ask about shipping or returns…",
      consoleAskSend: "Send",
      consoleNoteScript: "The exchange above is scripted — your messages go to the live agent.",
      consoleLiveChip: "Live reply",
      consoleErr: "Couldn't reach the agent — try again",
      consoleCountReplies: "replies",
      consoleCountEvents: "events",
      consoleCountLang: "languages",

      // ── Night band (ISSUE-127 — see the AR twin) ────────────────────
      nightTitle: "Your agent answers while the world sleeps",
      nightSub: "At 2 a.m. or Friday afternoon: instant replies from your sources, leads captured overnight — waiting for your team in the morning.",
      nightT1: "Shipping question answered from source",
      nightT2: "Lead captured with details",
      nightT3: "Morning appointment booked",
      nightNote: "Illustrative around-the-clock behavior — not customer data.",
      nightDialAria: "Hour dial — agent activity through the day",
      nightNow: "Now",

      // ── Product truth band (ISSUE-127 — replaces persona testimonials) ──
      ptEyebrow: "Straight from the product",
      ptTitle: "Real interface, no actors",
      ptA1Title: "Answers cite their source",
      // Unique-copy law — see the AR twin.
      ptA1Q: "What are your opening hours?",
      ptA1A: "Saturday to Thursday, 10 a.m. until 11 p.m.; Fridays from 4 p.m.",
      ptA1Cite: "Store profile",
      ptA2Title: "Human takeover, one click",
      ptA2State: "AI paused — your teammate replies now",
      ptA3Title: "Events reach your systems",
      ptA3Body: "Instant webhooks on every lead, handoff, and appointment — over a public API.",
      ptNote: "Real product UI on sample data — not customer testimonials.",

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
      featuresTitle: "Features that serve your business",
      howEyebrow: "How it works",
      howTitle: "From zero to live agent",
      solutionsEyebrow: "Solutions",
      solutionsTitle: "One agent for every industry",
      pricingEyebrow: "Pricing",
      pricingTitle: "Clear plans that grow with you",
      faqEyebrow: "FAQ",
      faqTitle: "Before you start",
      faqSub: "Didn't find your answer?",

      // ── Features ───────────────────────────────────────────────────
      feature1Title: "Native Arabic intelligence",
      feature2Title: "Outcomes, not just chats",
      feature3Title: "No-code setup",
      feature4Title: "Permissions you control",
      feature5Title: "Human + AI teamwork",
      feature6Title: "Usage transparency",

      // ── Features bento showcase ────────────────────────────
      chartLast7: "Last 7 days",
      // Micro-caption on the sample metric chips — see the AR twin above.
      sampleCaption: "Sample data",
      metricConvos: "Conversations resolved",
      metricLeads: "Leads captured",
      metricAppts: "Appointment requests",
      // Language specimens are LOCALE-INVARIANT — see the AR twin above.
      bentoArReply: "بالتأكيد! 2-3 أيام للدمام والشحن 30 ر.س — أسجّل طلبك؟",
      bentoEnReply: "Certainly! 2-3 days to Dammam, shipping SAR 30 — log your order?",
      specTagAr: "عربي",
      specTagEn: "EN",
      // Bento mini-visual labels — see the AR twin above.
      bentoSegAr: "Arabic",
      bentoSegEn: "EN",
      bentoLangAria: "Agent language toggle — illustrative",
      bentoSrcWeb: "Website link",
      bentoSrcQa: "Q&A ×12",
      bentoSrcText: "Pasted text",
      bentoSrcAdd: "Add source",
      bentoEmbedCaption: "The only line you'll paste",
      bentoPermAppts: "Appointment requests",
      bentoPermLead: "Collect lead details",
      bentoPermMktg: "Marketing messages",
      bentoPermAria: "Agent permissions — illustrative",
      bentoBotTag: "AI agent",
      bentoHumanTag: "Your teammate",
      bentoPaused: "AI paused",
      bentoUsageLabel: "Messages this month",
      bentoUsageOf: "of {n}",

      // ── How it works ───────────────────────────────────────────────
      howStep1Title: "Create your agent",
      howStep1Desc: "Your business name and goal — one sentence.",
      howStep2Title: "Teach it your business",
      howStep2Desc: "Links, Q&A, or text — it answers from them.",
      howStep3Title: "Test before publishing",
      howStep3Desc: "Instant playground — verify answers first.",
      howStep4Title: "Publish to your channels",
      howStep4Desc: "One line of code. WhatsApp in guided steps.",
      // Tour frame (ISSUE-127 P10 film) — see the AR twin above.
      howFilmAria: "Product tour — four steps to your live agent",

      // ── How-it-works product mock (wizard + playground) ──────────
      howMockNameLabel: "Business name",
      howMockNameValue: "Al Reef Supplies Store",
      howMockGoalLabel: "Agent goal",
      howMockGoalValue: "Answer customers and schedule orders",
      howMockPubState: "Ready to publish",
      // Playground verification row — see the AR twin above.
      howMockVerify: "Grounded in your sources",

      // ── Solutions ──────────────────────────────────────────────────
      solEcomTitle: "E-commerce",
      solEcomDesc: "Shipping and returns questions + order capture.",
      solRealtorTitle: "Real estate",
      solRealtorDesc: "Screens serious buyers and books viewings.",
      solProTitle: "Professional services",
      solProDesc: "Instant answers, booked consultations.",
      solApptTitle: "Appointments & bookings",
      solApptDesc: "Clinics and salons — bookings reach your team.",
      // Mini chat scenario — e-commerce card only; see the AR twin above.
      solEcomQ: "Available in size L? How long is delivery?",
      solEcomA: "Yes! Delivery in 2-3 days — complete your order?",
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
      cmpSub: "Based on what global platforms publish.",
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
      cmpS2W: "Flat monthly plans",
      cmpS2O: "USD credits + add-on fees",
      cmpS3W: "Website today + WhatsApp (sandbox)",
      cmpS3O: "Channels gated to higher tiers",
      cmpS4W: "Shared inbox from day one",
      cmpS4O: "Complex setup, higher cost",
      cmpS5W: "Try it above — no signup",
      cmpS5O: "Demo behind a form or call",
      cmpS6W: "Self-serve, no setup calls",
      cmpS6O: "Setup calls & consultants",
      // Varied late-funnel CTA (A1-28) — see the AR twin above.
      cmpCta: "Try Wasil free",

      // ── Capabilities (verified platform facts — used by Showcase) ─
      capWidget: "Website widget",
      capApi: "Public API + Webhooks",
      capAppts: "Appointment requests",
      capHandoff: "Instant human handoff",
      capSecurityTitle: "Security built in",
      capIsolation: "Per-business data isolation",
      capRoles: "Roles and fine-grained permissions",
      capAudit: "Audit log",
      cap2fa: "Two-factor (2FA)",

      // ── Showcase / integrations (absorbs the capabilities band) ────
      showEyebrow: "Channels & integrations",
      showTitle: "Connects to your site, WhatsApp, and team",
      // Channel rows — titles reuse capWidget/capApi; only the descriptions
      // are new. WhatsApp copy states the sandbox reality honestly (ISSUE-030).
      showRow1Desc: "Any site, in your brand colors.",
      showRow2Title: "WhatsApp, ready to connect",
      showRow2Desc: "Via the WhatsApp Business API — sandbox until Meta approval.",
      showRow3Desc: "API keys + webhooks: leads, handoffs, appointments.",
      // Payments status (A1-03 + ISSUE-117) — must agree with pricingPayNote
      // ("Online payments coming soon"). Currency-neutral on the marketing
      // surface; the Saudi PSP (mada) plan stays in the app's billing notes.
      showBilling: "Billing on Stripe — live payments coming soon",

      // ── Showcase mock samples (unique — never reused elsewhere) ──
      // Payment-methods Q&A is globally legible (ISSUE-117 globalization:
      // was a mada question — Saudi-market-specific).
      showWidgetQ: "What payment methods do you accept?",
      showWidgetA: "Cards, digital wallets, and bank transfer. Shall I complete your order?",

      // ── Pricing ────────────────────────────────────────────────────
      // Trial banner — see the AR twin above.
      pricingTrialHead: "14 days free — no card, then pick your plan",
      // ISSUE-118 global clarity — see the AR twin above.
      pricingCurrencyNote: "Prices in Saudi Riyal (SAR)",
      // Billing-cadence toggle (Wave P23) — see the AR twin above: annual =
      // monthly × 10, derived from the published "2 months free" offer.
      billingPeriodLabel: "Billing period",
      billingMonthly: "Monthly",
      billingAnnual: "Annual",
      annualSaveChip: "2 months free",
      // fmtSAR already renders the currency ("SAR 449") — the unit adds only the cadence.
      priceUnit: "/ month",
      priceUnitAnnual: "/ year",
      popularBadge: "Recommended",
      pricingCta: "Get started",
      // Per-plan CTA labels — BUSINESS is the sales path.
      planCtaSales: "Contact sales",
      // Quota strip labels — see the AR twin above.
      planQAgents: "agents",
      planQMsgs: "msgs/mo",
      planQSources: "sources",
      planQMembers: "members",
      // Static annual line (A1-04 → Wave P23) — see the AR twin above.
      annualLine: "Annual plan: 2 months free",
      // First feature row on paid tiers (GROWTH/BUSINESS).
      planEscalation: "Everything in {plan}, plus:",
      pricingVatNote: "VAT shown at checkout",
      pricingPayNote: "Online payments coming soon",
      pricingEnterprise: "Enterprise? Custom pricing.",
      // Honesty law (QA S6) — see the AR twin above: managing plans in-app is
      // true; paid activation is NOT promised.
      pricingSelfServe: "Manage your plan in Billing.",
      pricingEnterpriseCta: "Contact sales",
      // Quiet cross-link to the comparison band — see the AR twin above.
      pricingCompareLink: "Compare plans",

      // ── FAQ ────────────────────────────────────────────────────────
      faqQ1: "Does it understand Arabic dialects?",
      faqA1: "It understands formal and everyday Arabic, replying in your customer's language.",
      faqQ2: "How does it learn my business?",
      faqA2: "Add links, Q&A, or text — it answers only from them, never invents.",
      faqQ3: "Can a human take over the conversation?",
      faqA3: "Yes — instant handoff; automated replies pause while your employee steps in.",
      faqQ4: "How is the cost calculated?",
      faqA4: "Monthly subscription, clear limits — usage visible in your dashboard.",
      faqQ5: "Is my data safe?",
      faqA5: "Per-customer data isolation, granular permissions, audit log.",
      faqQ6: "What does the free trial include?",
      // ISSUE-118 honesty: dropped "Lead capture and appointments start on
      // Growth" — not server-enforced; see the AR twin above.
      faqA6: "14 days, 2 agents, 100 messages/month, 5 knowledge sources. Messages pause after — your data stays.",

      // ── Final CTA ──────────────────────────────────────────────────
      finalTitle: "Ready to serve your customers instantly?",
      // The closing exchange — see the AR twin above.
      finalChatQ: "When can I launch my agent?",
      finalChatA: "Now — live on your site today",
      finalYours: "The next message is yours",
      finalCta: "Create your agent now",

      // ── Footer ─────────────────────────────────────────────────────
      footerTagline: "Turns customer conversations into results.",
      footerProduct: "Product",
      footerResources: "Resources",
      footerPrivacy: "Privacy",
      footerTerms: "Terms of Service",
      footerHelp: "Help",
      // ISSUE-127: de-regionalized — see the AR twin.
      footerRights: "Wasil AI",
      footerTop: "Back to top",
      // Real contact used by the pricing enterprise mailto — reused verbatim.
      footerContact: "Contact us",

      // ── Testimonials (mid-page proof) ─────────────────────────────
      testiEyebrow: "Examples",
      testiTitle: "How it serves businesses like yours",
      // Disclosure for the illustrative persona quotes (honesty law) — mirrors
      // the AR twin's claim-free phrasing (A1-05: "on Wasil"/"we serve"
      // asserted a customer base the page cannot back).
      trustNote: "Illustrative examples, not customer testimonials.",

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
      metaTitle: "Wasil AI — Hire an AI employee 24/7",
      metaDescription:
        "An AI agent that answers your customers, captures leads, and books appointments — on your site.",
      metaPrivacyTitle: "Privacy Policy — Wasil AI",
      metaPrivacyDesc: "How Wasil AI collects, uses, and protects your data — draft pending legal review.",
      metaTermsTitle: "Terms of Service — Wasil AI",
      metaTermsDesc: "Terms of using the Wasil AI platform and service limits — draft pending legal review.",
      metaHelpTitle: "Help Center — Wasil AI",
      metaHelpDesc: "Wasil guide: agents, sources, channels, billing.",
    },
  },
} as const;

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
