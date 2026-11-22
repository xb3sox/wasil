"use client";
// Settings/channels gating fixes dictionary — owned by Task 2-b (role gates,
// confirm dialogs, inline validation). Namespace root key: "settingsfix".
// Registered centrally in i18n/index.tsx by the coordinator; referenced from
// the UI as t("settingsfix.xxx").

export const settingsfix = {
  ar: {
    settingsfix: {
      needsAdmin: "يتطلب صلاحية مدير",
      auditLocked: "سجل التدقيق للمدير فقط",
      revokeTitle: "إبطال الدعوة؟",
      revokeDesc: "لن يعمل الرابط للتسجيل بعد الإبطال.",
      webhookDeleted: "تم حذف الويب هوك",
      integrations: "التكاملات",
      // Integrations tab head (Wave P23 visual pass) — the heading + lead
      // that ride above the decorative card field; the two functional
      // cards below keep their integrations.* titles from the core dict.
      intHeading: "اربط واصل بأنظمتك",
      intLead: "مفاتيح API تشغّل وكلاءك من أي نظام، وويب هوكس موقّعة توصلك بأحداث المنصة لحظيًا.",
      emailInvalid: "أدخل بريدًا إلكترونيًا صحيحًا",
      phoneInvalid: "أدخل رقمًا صحيحًا مع رمز الدولة، مثل ‎+9665XXXXXXXX",
      // Workspace locale select / data-tab retention select — instant-apply note.
      localeInstant: "يُطبَّق فورًا",
      // Integrations — empty key-name submit attempt.
      nameRequired: "اسم المفتاح مطلوب",
      // Audit tab — the API serves the latest 100 events only.
      auditCap: "يُعرض آخر 100 حدث",
      // Team invite link block — keyboard copy hint.
      copyKbdHint: "للنسخ السريع",
    },
  },
  en: {
    settingsfix: {
      needsAdmin: "Requires admin",
      auditLocked: "Audit log is admin-only",
      revokeTitle: "Revoke invite?",
      revokeDesc: "The link can no longer be used to join.",
      webhookDeleted: "Webhook deleted",
      integrations: "Integrations",
      // Integrations tab head (Wave P23) — see the AR twin above.
      intHeading: "Connect Wasil to your systems",
      intLead: "API keys drive your agents from any system, and signed webhooks stream platform events in real time.",
      emailInvalid: "Enter a valid email address",
      phoneInvalid: "Enter a valid number with country code, e.g. +9665XXXXXXXX",
      // Workspace locale select / data-tab retention select — instant-apply note.
      localeInstant: "Applies immediately",
      // Integrations — empty key-name submit attempt.
      nameRequired: "Key name is required",
      // Audit tab — the API serves the latest 100 events only.
      auditCap: "Showing the latest 100 events",
      // Team invite link block — keyboard copy hint.
      copyKbdHint: "to copy quickly",
    },
  },
} as const;
