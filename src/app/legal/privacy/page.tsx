import type { Metadata } from "next";
import { cookies } from "next/headers";
import { LegalPage } from "@/components/marketing/legal-page";
import { marketing } from "@/lib/i18n/dicts/marketing";

// Cookie-aware per-route metadata (ISSUE-109 A3-01/02/04): the legal pages
// previously exported only a title — the root layout's canonical "/" and the
// landing's og:title/og:url/description leaked through Next's shallow merge,
// so crawlers saw this page as a duplicate of the homepage while sitemap.ts
// listed it for indexing. Now: own canonical, og card and description.
export async function generateMetadata(): Promise<Metadata> {
  const saved = (await cookies()).get("wasil_lang")?.value;
  const lang: "ar" | "en" = saved === "en" ? "en" : "ar";
  const m = marketing[lang].landing;
  return {
    title: m.metaPrivacyTitle,
    description: m.metaPrivacyDesc,
    alternates: { canonical: "/legal/privacy" },
    openGraph: {
      title: m.metaPrivacyTitle,
      description: m.metaPrivacyDesc,
      url: "/legal/privacy",
    },
  };
}

export default function Page() {
  return <LegalPage section="privacy" />;
}
