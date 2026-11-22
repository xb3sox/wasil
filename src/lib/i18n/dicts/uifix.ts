"use client";
// UI kit adoption fixes dictionary — ISSUE-101 B4/B6 residual batches
// (HoverCard citations + chunk previews, source-manager Combobox, playground
// test-brief panel). Namespace root key: "uifix"; registered centrally in
// i18n/index.tsx; referenced from the UI as t("uifix.xxx").
// ISSUE-065 parity: every key ships in ar + en, verbatim symmetrical.

export const uifix = {
  ar: {
    uifix: {
      chat: {
        // Citation HoverCard (chat-bubble.tsx) — replaces the title-attr chip
        // so touch + keyboard users get the same metadata hover users had.
        citationSource: "مصدر معرفي",
        citationChunk: "المقطع #{n}",
        citationRelevance: "تطابق {p}%",
        // ISSUE-127 C1 (2026-11-22): Sources/InlineCitation re-author — the
        // "+N" chip label, stepper controls and the wordy n/m counter
        // (digits stay Latin per the tabular-nums convention).
        citationMore: "عرض بقية المصادر ({n})",
        citationPrev: "المصدر السابق",
        citationNext: "المصدر التالي",
        citationOf: "المصدر {n} من {m}",
      },
      kb: {
        // Source-table HoverCard summary + source-manager agent Combobox.
        searchAgents: "ابحث عن وكيل…",
        noAgentsMatch: "لا يوجد وكيل مطابق",
        hoverHint: "انقر لفتح المعاينة الكاملة",
      },
      pg: {
        // Playground test-brief panel (Resizable split, B6).
        briefTitle: "بطاقة الاختبار",
        briefEmpty: "لا توجد تعليمات بعد — أضفها من تبويب التعليمات ثم جرّبها هنا.",
      },
    },
  },
  en: {
    uifix: {
      chat: {
        citationSource: "Knowledge source",
        citationChunk: "Chunk #{n}",
        citationRelevance: "{p}% match",
        citationMore: "Show remaining sources ({n})",
        citationPrev: "Previous source",
        citationNext: "Next source",
        citationOf: "Source {n} of {m}",
      },
      kb: {
        searchAgents: "Search agents…",
        noAgentsMatch: "No agents match",
        hoverHint: "Click to open the full preview",
      },
      pg: {
        briefTitle: "Test brief",
        briefEmpty: "No instructions yet — add them in the Instructions tab, then test here.",
      },
    },
  },
} as const;
