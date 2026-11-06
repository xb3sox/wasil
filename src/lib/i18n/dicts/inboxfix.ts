"use client";
// Inbox/billing polish dictionary — owned by Task 2-f (a11y + UX fixes).
// Namespace root key: "inboxfix". Registered centrally in i18n/index.tsx by the
// coordinator; referenced from the UI as t("inboxfix.xxx").

export const inboxfix = {
  ar: {
    inboxfix: {
      title: "المحادثات",
      resolveTitle: "إنهاء المحادثة؟",
      resolveDesc: "تُعلَّم المحادثة محلولة ويتوقف الذكاء عن الردود.",
      clearSearch: "مسح البحث",
      phoneInvalid: "أدخل رقمًا صحيحًا، مثل \u200E+9665XXXXXXXX",
      filteredHint: "تُطبق التصفية على المحادثات المحمّلة فقط",
      ledgerCap: "أحدث 50 سجلًا",
    },
  },
  en: {
    inboxfix: {
      title: "Inbox",
      resolveTitle: "Resolve conversation?",
      resolveDesc: "Marks it resolved and stops AI replies on it.",
      clearSearch: "Clear search",
      phoneInvalid: "Enter a valid number, e.g. +9665XXXXXXXX",
      filteredHint: "Filtering applies to loaded conversations only",
      ledgerCap: "Latest 50 records",
    },
  },
} as const;
