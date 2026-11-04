// Share page dictionary — owned by Task 4-c (public agent page /chat/<publicId>).
// Namespace root key: "sharepage".
//
// NOTE: deliberately NO "use client" directive — the share page is
// self-contained (the I18nProvider lives inside the dashboard app shell), so
// the server component imports this dict directly and passes the strings down
// to the client component as props. A plain data module works on both sides;
// when the dict is registered centrally in src/lib/i18n/index.tsx later, the
// existing import style keeps working unchanged.

export const sharepage = {
  ar: {
    sharepage: {
      // ── Chat UI ──────────────────────────────────────────────────
      inputPlaceholder: "اكتب رسالتك…",
      send: "إرسال",
      thinking: "يكتب الآن…",
      errorGeneric: "تعذر إرسال الرسالة، حاول مجددًا.",
      sessionError: "تعذر بدء المحادثة — تحقق من الاتصال وأعد المحاولة.",
      retry: "إعادة المحاولة",
      welcomeFallback: "مرحبًا! كيف أقدر أخدمك اليوم؟",
      rateUp: "رد مفيد",
      rateDown: "رد غير مفيد",
      onlineNow: "متصل الآن",
      // ── Handoff / staff replies ─────────────────────────────────
      humanJoined: "فريق الدعم انضم — سيصلك رد الموظف هنا",
      // ── Header actions ──────────────────────────────────────────
      saveTranscript: "تنزيل نسخة من المحادثة",
      langToggle: "تغيير اللغة",
      // ── Transcript labels ───────────────────────────────────────
      transcriptMe: "أنا",
      transcriptAgent: "الوكيل",
      transcriptSystem: "النظام",
      // ── Branding ─────────────────────────────────────────────────
      poweredBy: "مدعوم من واصل AI",
      // ── Not-available screen ─────────────────────────────────────
      notAvailable: "هذه الصفحة غير متاحة",
      notAvailableDesc: "قد يكون الرابط غير صحيح أو أن الوكيل لم يعد نشطًا. تواصل مع صاحب النشاط للحصول على رابط صحيح.",
    },
  },
  en: {
    sharepage: {
      // ── Chat UI ──────────────────────────────────────────────────
      inputPlaceholder: "Type your message…",
      send: "Send",
      thinking: "Typing…",
      errorGeneric: "Could not send the message — please try again.",
      sessionError: "Could not start the chat — check your connection and retry.",
      retry: "Retry",
      welcomeFallback: "Hi! How can I help you today?",
      rateUp: "Helpful reply",
      rateDown: "Not helpful",
      onlineNow: "Online now",
      // ── Handoff / staff replies ─────────────────────────────────
      humanJoined: "Our team joined — staff replies will appear here",
      // ── Header actions ──────────────────────────────────────────
      saveTranscript: "Save chat transcript",
      langToggle: "Switch language",
      // ── Transcript labels ───────────────────────────────────────
      transcriptMe: "Me",
      transcriptAgent: "Agent",
      transcriptSystem: "System",
      // ── Branding ─────────────────────────────────────────────────
      poweredBy: "Powered by Wasil AI",
      // ── Not-available screen ─────────────────────────────────────
      notAvailable: "This page is not available",
      notAvailableDesc: "The link may be incorrect or the agent is no longer active. Please contact the business for a valid link.",
    },
  },
} as const;
