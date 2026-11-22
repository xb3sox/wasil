"use client";
// Shell/auth polish dictionary — owned by Task 2-a (role guard, hit areas,
// auth hints). Namespace root key: "shellfix". Registered centrally in
// i18n/index.tsx by the coordinator; referenced from the UI as t("shellfix.xxx").
// Task 1-a (sidebar-07 shell): the org-switcher dropdown and the footer
// user-menu strings live here too.

export const shellfix = {
  ar: {
    shellfix: {
      noAccess: "هذا القسم يتطلب صلاحية أعلى",
      forgot: "نسيت كلمة المرور؟ تواصل مع مالك مساحة العمل لإعادة تعيينها.",
      seedTitle: "تحميل بيانات تجريبية؟",
      seedDesc: "سيضيف محادثات وعملاء تجريبيين إلى مساحة العمل الحالية",
      sidebarSheetDesc: "يعرض قائمة التنقل الجانبية",
      // sidebar-07 shell (Task 1-a)
      orgsLabel: "مساحات العمل",
      createOrgDesc: "جهّز مساحة عمل منفصلة لفريق أو نشاط تجاري آخر — ستنتقل إليها مباشرة بعد الإنشاء.",
      themeLight: "الوضع الفاتح",
      themeDark: "الوضع الداكن",
      // Demo-role switcher (user menu, DEMO_MODE deployments only)
      demoRole: "تبديل الدور التجريبي",
      demoRoleSwitched: "تم التبديل إلى {role}",
    },
  },
  en: {
    shellfix: {
      noAccess: "This section requires a higher role",
      forgot: "Forgot your password? Ask your workspace owner to reset it.",
      seedTitle: "Load demo data?",
      seedDesc: "Adds sample conversations and leads to this workspace",
      sidebarSheetDesc: "Displays the navigation sidebar",
      // sidebar-07 shell (Task 1-a)
      orgsLabel: "Workspaces",
      createOrgDesc: "Set up a separate workspace for another team or business — you switch to it right after creation.",
      themeLight: "Light mode",
      themeDark: "Dark mode",
      // Demo-role switcher (user menu, DEMO_MODE deployments only)
      demoRole: "Switch demo role",
      demoRoleSwitched: "Switched to {role}",
    },
  },
} as const;
