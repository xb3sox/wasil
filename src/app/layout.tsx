import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import { IBM_Plex_Sans_Arabic, Inter } from "next/font/google";
import "./globals.css";
import { WIDGET_DEFAULT_COLOR } from "@/lib/widget-brand";
import { marketing } from "@/lib/i18n/dicts/marketing";

// ISSUE-035: fonts are self-hosted via next/font (build-time download, hashed
// immutable assets, zero render-blocking googleapis requests). Same families
// as the retired <link> stylesheet; the CSS variables feed the --font-wasil
// brand stack in globals.css (order preserved: Plex covers Arabic glyphs and
// is the primary face, Inter stays the Latin fallback — html[lang="en"]
// swaps the order so EN pages lead with Inter).
// ISSUE-109 A3-14: the 300 weight is unused anywhere in the app (verified
// by rg) — dropping it saves two woff2 downloads on first visit.
const plexSansArabic = IBM_Plex_Sans_Arabic({
  weight: ["400", "500", "600", "700"],
  subsets: ["arabic", "latin"],
  display: "swap",
  variable: "--font-plex-sans-arabic",
});

const inter = Inter({
  weight: ["400", "500", "600", "700"],
  subsets: ["latin"],
  display: "swap",
  variable: "--font-inter",
});

// SERP/share metadata lives in the marketing dict (ISSUE-109 A1-19/A1-23):
// layout.tsx imports it directly — the dict is a pure data module with NO
// "use client" (see its header), so server code reads the real strings.
// The previous hand-maintained mirror had already drifted (brand ×2 in the
// AR title, plural/singular mismatch with the hero). Keywords dropped
// (A3-06): a dead signal every engine ignores.
const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "https://wasil.ai";

/**
 * Metadata follows the saved UI language (wasil_lang cookie, same source as
 * the lang/dir on <html>). ISSUE-127: the default presentation is EN-first
 * (global from day one); Arabic stays first-class via the saved choice.
 */
export async function generateMetadata(): Promise<Metadata> {
  const saved = (await cookies()).get("wasil_lang")?.value;
  const lang: "ar" | "en" = saved === "ar" ? "ar" : "en";
  const m = marketing[lang].landing;
  return {
    metadataBase: new URL(SITE_URL),
    title: m.metaTitle,
    description: m.metaDescription,
    alternates: { canonical: "/" },
    openGraph: {
      type: "website",
      siteName: "Wasil AI",
      url: "/",
      title: m.metaTitle,
      description: m.metaDescription,
      locale: lang === "ar" ? "ar_SA" : "en_US",
      images: [{ url: "/og.png", width: 1200, height: 630, alt: "Wasil AI" }],
    },
    twitter: {
      card: "summary_large_image",
      title: m.metaTitle,
      description: m.metaDescription,
      images: ["/og.png"],
    },
    // Icons come from file conventions (src/app/favicon.ico, icon.svg,
    // apple-icon.png) which Next.js serves under hashed, immutable URLs —
    // immune to the path-only cache that once served a stale logo (ISSUE-050).
  };
}

export const viewport: Viewport = {
  themeColor: WIDGET_DEFAULT_COLOR,
  width: "device-width",
  initialScale: 1,
  // Notched/safe-area devices: the page paints edge-to-edge under system bars
  // (marketing surfaces pad their own safe areas) — WAVE-F.
  viewportFit: "cover",
};

/**
 * The saved UI language lives in the wasil_lang cookie (written by setLang),
 * so the server renders the correct lang/dir with no post-paint flip.
 */
export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const saved = (await cookies()).get("wasil_lang")?.value;
  const lang: "ar" | "en" = saved === "ar" ? "ar" : "en";
  return (
    <html
      lang={lang}
      dir={lang === "ar" ? "rtl" : "ltr"}
      className={`${plexSansArabic.variable} ${inter.variable}`}
      suppressHydrationWarning
    >
      {/* Toaster lives inside AppProviders (app-root.tsx) so sonner receives
          the picked theme + UI direction — QA-03. */}
      <body className="antialiased">{children}</body>
    </html>
  );
}
