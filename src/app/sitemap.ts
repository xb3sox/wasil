import type { MetadataRoute } from "next";

/**
 * App-router sitemap (replaces static public/sitemap.xml). Public surface
 * only — the marketing anchor + help/legal. Dashboard and share-chat pages
 * are session-scoped and stay unlisted. Origin derives from
 * NEXT_PUBLIC_SITE_URL (wasil.ai fallback) — same contract as robots.ts and
 * src/lib/server/seo.ts.
 */
const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "https://wasil.ai";

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: `${SITE_URL}/`, changeFrequency: "weekly", priority: 1.0 },
    { url: `${SITE_URL}/help`, changeFrequency: "monthly", priority: 0.5 },
    { url: `${SITE_URL}/legal/privacy`, changeFrequency: "yearly", priority: 0.3 },
    { url: `${SITE_URL}/legal/terms`, changeFrequency: "yearly", priority: 0.3 },
  ];
}
