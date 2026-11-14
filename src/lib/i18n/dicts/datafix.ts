"use client";
// Datafix dictionary — owned by Task 2-e (leads/appointments/analytics fixes).
// Namespace root key: "datafix". Registered centrally in i18n/index.tsx by the
// coordinator; referenced from the UI as t("datafix.xxx").

export const datafix = {
  ar: {
    datafix: {
      // Manual-add dialog inline validation (leads-view).
      emailInvalid: "أدخل بريدًا صحيحًا",
      // \u200E (LRM) before +966 keeps the example number readable inside the RTL sentence.
      phoneInvalid: "أدخل رقمًا صحيحًا، مثل \u200E+9665XXXXXXXX",
      // Count-badge hint — the list endpoints return no total, so the badge
      // counts loaded rows only when more pages exist.
      loadedOnly: "(المحملة)",
      apptCountFew: "{count} طلبات",
      // Lead delete confirm (leads-view).
      leadDeleteTitle: "حذف العميل المحتمل؟",
      leadDeleteDesc: "سيُحذف «{name}» نهائيًا.",
      leadDeleted: "تم حذف العميل المحتمل",
      // Lead add dialog + lead details sheet — empty name on submit attempt.
      nameRequired: "الاسم مطلوب",
      // Lead details sheet — unsaved-changes guard (self-guarded AlertDialog).
      discardTitle: "تجاهل التغييرات؟",
      discardDesc: "لديك تعديلات غير محفوظة على بيانات العميل — هل تريد المغادرة دون حفظ؟",
      discardAction: "تجاهل",
      // Data-tab danger confirm — live workspace-name match indicator.
      matchYes: "يطابق اسم المساحة",
      matchNo: "لا يطابق",
    },
  },
  en: {
    datafix: {
      emailInvalid: "Enter a valid email",
      phoneInvalid: "Enter a valid number, e.g. +9665XXXXXXXX",
      loadedOnly: "(loaded)",
      apptCountFew: "{count} requests",
      leadDeleteTitle: "Delete lead?",
      leadDeleteDesc: "«{name}» will be permanently deleted.",
      leadDeleted: "Lead deleted",
      // Lead add dialog + lead details sheet — empty name on submit attempt.
      nameRequired: "Name is required",
      // Lead details sheet — unsaved-changes guard (self-guarded AlertDialog).
      discardTitle: "Discard changes?",
      discardDesc: "You have unsaved changes to this lead — leave without saving?",
      discardAction: "Discard",
      // Data-tab danger confirm — live workspace-name match indicator.
      matchYes: "Matches workspace name",
      matchNo: "Doesn't match",
    },
  },
} as const;
