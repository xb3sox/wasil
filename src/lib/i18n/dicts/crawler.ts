"use client";
// Crawler dictionary — owned by Task 4-a (website-crawl knowledge ingestion).
// Namespace root key: "crawler". Registered centrally in i18n/index.tsx by the
// coordinator; referenced from the UI as t("crawler.xxx").

export const crawler = {
  ar: {
    crawler: {
      crawlOption: "جلب الصفحات المرتبطة",
      crawlHint: "اجلب الصفحات المرتبطة من نفس النطاق (حتى 8 صفحات)",
      crawled: "تمت فهرسة {pages} صفحة",
      crawledFew: "تمت فهرسة {pages} صفحات",
      crawlFailed: "تعذر جلب {failed} صفحة",
      crawlFailedFew: "تعذر جلب {failed} صفحات",
    },
  },
  en: {
    crawler: {
      crawlOption: "Crawl linked pages",
      crawlHint: "Also fetch linked pages from the same domain (up to 8)",
      crawled: "Indexed {pages} pages",
      crawledFew: "Indexed {pages} pages",
      crawlFailed: "{failed} page(s) could not be fetched",
      crawlFailedFew: "{failed} page(s) could not be fetched",
    },
  },
} as const;
