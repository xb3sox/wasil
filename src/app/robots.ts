import type { MetadataRoute } from "next";

/**
 * App-router robots (replaces static public/robots.txt). The sitemap URL now
 * derives from the deployment origin (NEXT_PUBLIC_SITE_URL with the wasil.ai
 * fallback — same contract src/lib/server/seo.ts documents) instead of a
 * hardcoded domain, so preview/staging deploys stop advertising a production
 * sitemap they don't own. Crawl rules are unchanged: the public surface stays
 * crawlable; session-scoped share-chat threads and the API stay out of
 * indexes. Link-preview bots (Twitter/Facebook) are not affected by crawl
 * rules — they fetch the landing/share pages directly for OG tags.
 */
const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "https://wasil.ai";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: ["/chat/", "/api/"],
      },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
