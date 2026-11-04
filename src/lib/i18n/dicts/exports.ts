"use client";
// Exports module dictionary — owned by Task 4-d (CSV export buttons on the
// leads and analytics toolbars). Namespace root key: "exports".

export const exports = {
  ar: {
    exports: {
      exportCsv: "تصدير CSV",
      exportHint: "تنزيل جميع السجلات بصيغة CSV (حتى 5000 صف)",
    },
  },
  en: {
    exports: {
      exportCsv: "Export CSV",
      exportHint: "Download all records as CSV (up to 5,000 rows)",
    },
  },
} as const;
