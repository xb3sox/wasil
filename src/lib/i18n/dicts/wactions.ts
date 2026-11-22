"use client";
// Widget extras + custom AI actions dictionary — Task 4-b.
// Namespace root key: "wactions". Registered centrally in src/lib/i18n/index.tsx
// by a later task; until then t("wactions.*") resolves via the ar fallback pass.

export const wactions = {
  ar: {
    wactions: {
      // ── Widget behaviour (widgetConfig) ─────────────────────────
      delay: "الفتح التلقائي (بالثواني)",
      delayHint: "يُفتح مربع المحادثة تلقائيًا بعد تحميل الصفحة — 0 يعني معطّل",
      delayInvalid: "أدخل رقمًا بين 0 و 60",
      hideBranding: "إخفاء العلامة",
      hideBrandingHint: "إخفاء شريط «مدعوم بواسطة واصل AI» من مربع المحادثة",
      avatarInitial: "الحرف التعريفي",
      avatarInitialPh: "مثال: و",
      avatarInitialHint: "حرف أو حرفان بدل الأيقونة — اتركه فارغًا لاستخدام أول حرف من الاسم",
      // ── Pre-chat form (ISSUE-127 C3) ─────────────────
      preChatTitle: "نموذج ما قبل المحادثة",
      preChatHint: "اطلب اسم الزائر ورقم جواله قبل بدء المحادثة — تُستخدم البيانات لتحديد هوية المحادثة فقط، ومعطّل افتراضيًا",
      preChatAskName: "طلب الاسم",
      preChatAskPhone: "طلب رقم الجوال",
      preChatNeedOne: "فعّل حقلًا واحدًا على الأقل (الاسم أو رقم الجوال)",

      // ── Custom AI actions (actions.customActions) ───────────────
      caTitle: "إجراءات مخصصة عبر API",
      caSub: "يستدعي الوكيل واجهاتك الخارجية عند طلب الزائر — حتى 3 إجراءات",
      caAdd: "إضافة إجراء",
      caMaxReached: "وصلت للحد الأقصى — 3 إجراءات لكل وكيل",
      caEmpty: "لا توجد إجراءات مخصصة بعد — أضف أول إجراء ليربط الوكيل بأنظمتك",
      caUnnamed: "إجراء بدون اسم",
      caToggle: "توسيع أو طي تفاصيل الإجراء",
      caDelete: "حذف الإجراء",
      caFixErrors: "صحّح الحقول المميزة بالأحمر ثم احفظ",
      caName: "الاسم",
      caNamePh: "مثال: حالة الطلب",
      caDesc: "الوصف",
      caDescPh: "ماذا يفعل هذا الإجراء ومتى يستخدمه الوكيل؟",
      caMethod: "طريقة الطلب",
      caUrl: "الرابط",
      caUrlPh: "https://api.example.com/orders/{query}",
      caUrlHint: "استخدم {query} — يُستبدل برسالة الزائر الأخيرة بعد ترميزها",
      caHeaders: "الترويسات",
      caHeadersHint: "حتى 5 ترويسات — تُرسل مع كل طلب",
      caHeaderKeyPh: "المفتاح — مثال: Authorization",
      caHeaderValuePh: "القيمة — مثال: Bearer sk_…",
      caAddHeader: "إضافة ترويسة",
      caBody: "جسم الطلب",
      caBodyPh: "{\"orderNumber\": \"{query}\"}",
      caBodyHint: "لطلبات POST فقط — حتى 1000 حرف",
      caKeywords: "كلمات التفعيل",
      caKeywordsPh: "حالة الطلب، تتبع شحنتي",
      caKeywordsHint: "افصل بينها بفاصلة — من كلمة إلى 10 كلمات (كل كلمة 2–40 حرفًا)",
      caRemoveHeader: "حذف الترويسة",

      // ── Card states ───────────────────────────────────────
      hasErrors: "تحتاج إصلاحًا",
      kwCount: "كلمات التفعيل: {count}",

      // ── Validation errors ───────────────────────────────────────
      errName: "الاسم مطلوب (1–60 حرفًا)",
      errDesc: "الوصف مطلوب (1–200 حرف)",
      errUrl: "الرابط مطلوب (حتى 500 حرف) ويجب أن يبدأ بـ http:// أو https://",
      errKeywords: "أضف كلمة تفعيل واحدة على الأقل (2–40 حرفًا لكل كلمة، حتى 10 كلمات)",
      errHeaderKey: "مفتاح الترويسة مطلوب (1–50 حرفًا)",
      errHeaderValue: "قيمة الترويسة مطلوبة (1–200 حرف)",
      errBody: "الحد الأقصى لجسم الطلب 1000 حرف",
    },
  },
  en: {
    wactions: {
      // ── Widget behaviour (widgetConfig) ─────────────────────────
      delay: "Auto-open delay (seconds)",
      delayHint: "Opens the chat panel automatically after page load — 0 keeps it off",
      delayInvalid: "Enter a number between 0 and 60",
      hideBranding: "Hide branding",
      hideBrandingHint: "Hide the \"Powered by Wasil AI\" bar from the chat widget",
      avatarInitial: "Avatar initial",
      avatarInitialPh: "e.g. W",
      avatarInitialHint: "One or two letters instead of the icon — empty reuses the name's first letter",
      // ── Pre-chat form (ISSUE-127 C3) ─────────────────
      preChatTitle: "Pre-chat form",
      preChatHint: "Ask for the visitor's name and phone before the chat starts — used only to identify the conversation; off by default",
      preChatAskName: "Ask for name",
      preChatAskPhone: "Ask for phone number",
      preChatNeedOne: "Enable at least one field (name or phone)",

      // ── Custom AI actions (actions.customActions) ───────────────
      caTitle: "Custom API actions",
      caSub: "The agent calls your endpoints when the visitor asks — max 3 per agent",
      caAdd: "Add action",
      caMaxReached: "Limit reached — 3 actions per agent",
      caEmpty: "No custom actions yet — add one to connect the agent to your systems",
      caUnnamed: "Unnamed action",
      caToggle: "Expand or collapse action details",
      caDelete: "Delete action",
      caFixErrors: "Fix the highlighted fields, then save",
      caName: "Name",
      caNamePh: "e.g. Get order status",
      caDesc: "Description",
      caDescPh: "What does this action do and when should the agent use it?",
      caMethod: "HTTP method",
      caUrl: "URL",
      caUrlPh: "https://api.example.com/orders/{query}",
      caUrlHint: "Use {query} — replaced with the URL-encoded last visitor message",
      caHeaders: "Headers",
      caHeadersHint: "Up to 5 headers — sent with every request",
      caHeaderKeyPh: "Key — e.g. Authorization",
      caHeaderValuePh: "Value — e.g. Bearer sk_…",
      caAddHeader: "Add header",
      caBody: "Request body",
      caBodyPh: "{\"orderNumber\": \"{query}\"}",
      caBodyHint: "POST requests only — up to 1000 characters",
      caKeywords: "Trigger keywords",
      caKeywordsPh: "order status, track my order",
      caKeywordsHint: "Comma-separated — 1 to 10 keywords (2–40 characters each)",
      caRemoveHeader: "Remove header",

      // ── Card states ───────────────────────────────────────
      hasErrors: "Needs fixing",
      kwCount: "Trigger keywords: {count}",

      // ── Validation errors ───────────────────────────────────────
      errName: "Name is required (1–60 characters)",
      errDesc: "Description is required (1–200 characters)",
      errUrl: "URL is required (up to 500 characters) and must start with http:// or https://",
      errKeywords: "Add at least one trigger keyword (2–40 characters each, up to 10)",
      errHeaderKey: "Header key is required (1–50 characters)",
      errHeaderValue: "Header value is required (1–200 characters)",
      errBody: "Request body is limited to 1000 characters",
    },
  },
} as const;
