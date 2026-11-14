"use client";
// Shell/auth polish dictionary — owned by Task 2-a (role guard, hit areas,
// auth hints). Namespace root key: "shellfix". Registered centrally in
// i18n/index.tsx by the coordinator; referenced from the UI as t("shellfix.xxx").

export const shellfix = {
  ar: {
    shellfix: {
      noAccess: "هذا القسم يتطلب صلاحية أعلى",
      forgot: "نسيت كلمة المرور؟ تواصل مع مالك مساحة العمل لإعادة تعيينها.",
      seedTitle: "تحميل بيانات تجريبية؟",
      seedDesc: "سيضيف محادثات وعملاء تجريبيين إلى مساحة العمل الحالية",
      sidebarSheetDesc: "يعرض قائمة التنقل الجانبية",
    },
  },
  en: {
    shellfix: {
      noAccess: "This section requires a higher role",
      forgot: "Forgot your password? Ask your workspace owner to reset it.",
      seedTitle: "Load demo data?",
      seedDesc: "Adds sample conversations and leads to this workspace",
      sidebarSheetDesc: "Displays the navigation sidebar",
    },
  },
} as const;
