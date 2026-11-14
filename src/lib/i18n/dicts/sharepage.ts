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
      errorGeneric: "تعذر الإرسال، حاول مجددًا.",
      sessionError: "تعذر بدء المحادثة — تحقق من الاتصال وحاول مجددًا.",
      retry: "أعد المحاولة",
      welcomeFallback: "مرحبًا! كيف أساعدك؟",
      rateUp: "رد مفيد",
      rateDown: "رد غير مفيد",
      onlineNow: "متصل الآن",
      // ── Handoff / staff replies ─────────────────────────────────
      humanJoined: "انضم فريق الدعم — سيصلك الرد هنا",
      // ── Header actions ──────────────────────────────────────────
      saveTranscript: "تنزيل المحادثة",
      langToggle: "تغيير اللغة",
      // ── A11y ──────────────────────────────────────────────
      messageInputLabel: "نص رسالتك",
      skipToChat: "تخطَّ إلى مربّع الكتابة",
      jumpToEnd: "انتقل إلى أحدث رسالة",
      // ── Transcript labels ───────────────────────────────────────
      transcriptMe: "أنا",
      transcriptAgent: "الوكيل",
      transcriptSystem: "النظام",
      // ── Branding ─────────────────────────────────────────────────
      poweredBy: "مدعوم من واصل AI",
      // ── Not-available screen ─────────────────────────────────────
      notAvailable: "الصفحة غير متاحة",
      notAvailableDesc: "قد يكون الرابط خاطئًا أو الوكيل غير نشط. تواصل مع صاحب النشاط لرابط صحيح.",
      // ── WAVE-D audit additions ──────────────────────────────────
      // Neutral AI-assisted subtitle (presence honesty: the share config
      // carries no agent paused-state, so the header never claims "online").
      aiAssisted: "يرد فورًا · مدعوم بالذكاء الاصطناعي",
      // Language toggle labels — self-names of the target language (parity
      // keys exist in both locales even though the values never localize).
      langToggleToAr: "العربية",
      langToggleToEn: "English",
      // Starter chips group label.
      startersLabel: "اقتراحات للبدء",
      // Poller-death strip (live updates stopped after repeated failures).
      pausedTitle: "توقفت التحديثات الحية",
      reconnect: "إعادة الاتصال",
      // Thumbs-down inline note (the /rate endpoint accepts an optional note).
      rateNoteLabel: "أضف تعليقًا (اختياري)",
      rateNotePh: "ما الذي كان ناقصًا في الرد؟",
      rateNoteSent: "تم إرسال ملاحظتك، شكرًا لك",
      // Markdown fenced-code copy (mirrors common.copyCode in the dashboard
      // dicts — the share page reads this dict directly, no I18nProvider).
      copyCode: "نسخ الكود",
    },
  },
  en: {
    sharepage: {
      // ── Chat UI ──────────────────────────────────────────────────
      inputPlaceholder: "Type your message…",
      send: "Send",
      thinking: "Typing…",
      errorGeneric: "Couldn't send — try again.",
      sessionError: "Couldn't start the chat — check your connection and retry.",
      retry: "Retry",
      welcomeFallback: "Hi! How can I help?",
      rateUp: "Helpful reply",
      rateDown: "Not helpful",
      onlineNow: "Online now",
      // ── Handoff / staff replies ─────────────────────────────────
      humanJoined: "Our team joined — replies will appear here",
      // ── Header actions ──────────────────────────────────────────
      saveTranscript: "Save transcript",
      langToggle: "Switch language",
      // ── A11y ──────────────────────────────────────────────
      messageInputLabel: "Your message text",
      skipToChat: "Skip to the message box",
      jumpToEnd: "Jump to latest message",
      // ── Transcript labels ───────────────────────────────────────
      transcriptMe: "Me",
      transcriptAgent: "Agent",
      transcriptSystem: "System",
      // ── Branding ─────────────────────────────────────────────────
      poweredBy: "Powered by Wasil AI",
      // ── Not-available screen ─────────────────────────────────────
      notAvailable: "Page not available",
      notAvailableDesc: "The link may be wrong or the agent is no longer active. Contact the business for a valid one.",
      // ── WAVE-D audit additions ──────────────────────────────────
      // Neutral AI-assisted subtitle (presence honesty: the share config
      // carries no agent paused-state, so the header never claims "online").
      aiAssisted: "Replies instantly · AI-powered",
      // Language toggle labels — self-names of the target language (parity
      // keys exist in both locales even though the values never localize).
      langToggleToAr: "العربية",
      langToggleToEn: "English",
      // Starter chips group label.
      startersLabel: "Starter suggestions",
      // Poller-death strip (live updates stopped after repeated failures).
      pausedTitle: "Live updates paused",
      reconnect: "Reconnect",
      // Thumbs-down inline note (the /rate endpoint accepts an optional note).
      rateNoteLabel: "Add a comment (optional)",
      rateNotePh: "What was missing in the reply?",
      rateNoteSent: "Note sent — thank you",
      // Markdown fenced-code copy (mirrors common.copyCode in the dashboard
      // dicts — the share page reads this dict directly, no I18nProvider).
      copyCode: "Copy code",
    },
  },
} as const;
