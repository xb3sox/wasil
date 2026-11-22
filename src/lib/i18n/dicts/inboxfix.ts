"use client";
// Inbox/billing polish dictionary — owned by Task 2-f (a11y + UX fixes).
// Namespace root key: "inboxfix". Registered centrally in i18n/index.tsx by the
// coordinator; referenced from the UI as t("inboxfix.xxx").

export const inboxfix = {
  ar: {
    // common.* keys ride along via the central deep-merge (ISSUE-065 parity:
    // every addition ships in ar + en). copyCode mirrors sharepage.copyCode
    // so chat/markdown surfaces say the same thing on both sides.
    common: {
      copyCode: "نسخ الكود",
    },
    inboxfix: {
      title: "المحادثات",
      resolveTitle: "إنهاء المحادثة؟",
      resolveDesc: "تُعلَّم المحادثة محلولة ويتوقف الذكاء عن الردود.",
      clearSearch: "مسح البحث",
      phoneInvalid: "أدخل رقمًا صحيحًا، مثل \u200E+9665XXXXXXXX",
      filteredHint: "تُطبق التصفية على المحادثات المحمّلة فقط",
      ledgerCap: "أحدث 50 سجلًا",
      // WAVE-D audit additions
      moreActions: "إجراءات إضافية",
      // P23 — mobile details Sheet description + saved-replies slash footer.
      detailsSheetDesc: "تفاصيل المحادثة وجهة الاتصال والملاحظات الخاصة",
      slashNavHint: "للتنقل · Enter للإدراج · Esc للإغلاق",
      // showAllCitations retired (ISSUE-127 C1): MoreSourcesChip carries its
      // own citationMore key in uifix.
    },
  },
  en: {
    common: {
      copyCode: "Copy code",
    },
    inboxfix: {
      title: "Inbox",
      resolveTitle: "Resolve conversation?",
      resolveDesc: "Marks it resolved and stops AI replies on it.",
      clearSearch: "Clear search",
      phoneInvalid: "Enter a valid number, e.g. +9665XXXXXXXX",
      filteredHint: "Filtering applies to loaded conversations only",
      ledgerCap: "Latest 50 records",
      // WAVE-D audit additions
      moreActions: "More actions",
      // P23 — mobile details Sheet description + saved-replies slash footer.
      detailsSheetDesc: "Conversation, contact and private-notes details",
      slashNavHint: "to navigate · Enter to insert · Esc to close",
      // showAllCitations retired (ISSUE-127 C1): MoreSourcesChip carries its
      // own citationMore key in uifix.
    },
  },
} as const;
