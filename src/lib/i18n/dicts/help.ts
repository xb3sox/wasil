// Help Center (in-app view) chrome strings — ISSUE-049 moved them out of
// help-view.tsx into the dict pipeline so the parity checker sees them.
// FAQ content itself lives in src/lib/help-content.ts (t() returns strings
// only; arrays are impossible — ISSUE-046 item 1).
export const help = {
  ar: {
    help: {
      sub: "ابحث أو تصفّح الأسئلة حسب الموضوع.",
      searchPh: "ابحث في الأسئلة الشائعة…",
      searchLabel: "البحث في مركز المساعدة",
      clear: "مسح",
      quick: "إجراءات سريعة",
      qaAgents: "إدارة الوكلاء",
      qaAgentsSub: "أنشئ وكيلًا أو عدّل معرفته",
      qaChannels: "ربط القنوات",
      qaChannelsSub: "ويدجت الموقع وواتساب",
      qaBilling: "الاشتراك والفواتير",
      qaBillingSub: "الخطط والحصة الشهرية",
      noResults: "لا نتائج مطابقة",
      noResultsSub: "جرّب كلمات أخرى أو راسل الدعم.",
      contactSub: "فريق واصل يرد على بريدك خلال يوم عمل.",
      contactBtn: "مراسلة الدعم",
    },
  },
  en: {
    help: {
      sub: "Search or browse by topic.",
      searchPh: "Search the FAQs…",
      searchLabel: "Search the help center",
      clear: "Clear search",
      quick: "Quick actions",
      qaAgents: "Manage agents",
      qaAgentsSub: "Create an agent or edit its knowledge",
      qaChannels: "Connect channels",
      qaChannelsSub: "Website widget and WhatsApp",
      qaBilling: "Billing & usage",
      qaBillingSub: "Plans and monthly quota",
      noResults: "No matching results",
      noResultsSub: "Try different keywords, or contact support.",
      contactSub: "We reply to your email within one business day.",
      contactBtn: "Contact support",
    },
  },
};
