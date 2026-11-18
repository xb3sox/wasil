import type { Metadata } from "next";
import { cookies } from "next/headers";
import { LegalPage } from "@/components/marketing/legal-page";
import { marketing } from "@/lib/i18n/dicts/marketing";

// Cookie-aware per-route metadata (ISSUE-109 A3-01/02/04) — see the privacy
// twin: own canonical, og card and description instead of inheriting the
// landing's from the root layout's shallow merge.
export async function generateMetadata(): Promise<Metadata> {
  const saved = (await cookies()).get("wasil_lang")?.value;
  const lang: "ar" | "en" = saved === "en" ? "en" : "ar";
  const m = marketing[lang].landing;
  return {
    title: m.metaTermsTitle,
    description: m.metaTermsDesc,
    alternates: { canonical: "/legal/terms" },
    openGraph: {
      title: m.metaTermsTitle,
      description: m.metaTermsDesc,
      url: "/legal/terms",
    },
  };
}

export default function Page() {
  return <LegalPage section="terms" />;
}
