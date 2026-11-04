"use client";
// Settings/channels gating fixes dictionary — owned by Task 2-b (role gates,
// confirm dialogs, inline validation). Namespace root key: "settingsfix".
// Registered centrally in i18n/index.tsx by the coordinator; referenced from
// the UI as t("settingsfix.xxx").

export const settingsfix = {
  ar: {
    settingsfix: {
      needsAdmin: "يتطلب صلاحية مدير",
      auditLocked: "سجل التدقيق متاح لمن يملك صلاحية مدير",
      revokeTitle: "إبطال الدعوة؟",
      revokeDesc: "لن يتمكن أصحاب الرابط من التسجيل بعد الإبطال.",
      webhookDeleted: "تم حذف الويب هوك",
      integrations: "التكاملات",
      emailInvalid: "أدخل بريدًا إلكترونيًا صحيحًا",
      phoneInvalid: "أدخل رقمًا صحيحًا مع رمز الدولة، مثل ‎+9665XXXXXXXX",
    },
  },
  en: {
    settingsfix: {
      needsAdmin: "Requires admin",
      auditLocked: "The audit log is available to admins",
      revokeTitle: "Revoke invite?",
      revokeDesc: "The link can no longer be used to join.",
      webhookDeleted: "Webhook deleted",
      integrations: "Integrations",
      emailInvalid: "Enter a valid email address",
      phoneInvalid: "Enter a valid number with country code, e.g. +9665XXXXXXXX",
    },
  },
} as const;
