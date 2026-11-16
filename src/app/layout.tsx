import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import { IBM_Plex_Sans_Arabic, Inter } from "next/font/google";
import "./globals.css";
import { WIDGET_DEFAULT_COLOR } from "@/lib/widget-brand";

// ISSUE-035: fonts are self-hosted via next/font (build-time download, hashed
// immutable assets, zero render-blocking googleapis requests). Same families
// and weights as the retired <link> stylesheet; the CSS variables feed the
// --font-wasil brand stack in globals.css (order preserved: Plex covers
// Arabic glyphs and is the primary face, Inter stays the Latin fallback).
const plexSansArabic = IBM_Plex_Sans_Arabic({
  weight: ["300", "400", "500", "600", "700"],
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

// Keep in sync with the landing hero copy (src/lib/i18n/dicts/marketing.ts —
// heroTitle1/heroTitle2/heroSub); the dict is a client module, so the server
// metadata mirrors the strings here.
const META = {
  ar: {
    title: "واصل AI — Wasil AI | موظفون أذكياء يخدمون عملاءك 24/7",
    description:
      "منصة سعودية أولًا لإنشاء وكلاء أذكياء يردون على عملائك بالعربية والإنجليزية، يجمعون العملاء المحتملين، ويحجزون المواعيد — عبر موقعك وواتساب.",
    keywords: ["واصل", "Wasil AI", "ذكاء اصطناعي", "chatbot", "السعودية", "واتساب", "خدمة عملاء"],
    ogLocale: "ar_SA",
  },
  en: {
    title: "Wasil AI — Hire an AI employee that serves your customers 24/7",
    description:
      "Answers your customers from your own knowledge, captures leads, books appointments, and hands over to your team — on your website and WhatsApp.",
    keywords: ["Wasil AI", "AI agent", "chatbot", "Saudi Arabia", "WhatsApp", "customer service", "Arabic AI"],
    ogLocale: "en_US",
  },
} as const;

// Canonical origin for share-preview URLs. Override with NEXT_PUBLIC_SITE_URL
// when the product is served from a different domain; the fallback is the
// brand domain already used across the product (widget UA, email links).
const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "https://wasil.ai";

/**
 * Metadata follows the saved UI language (wasil_lang cookie, same source as
 * the lang/dir on <html>) — an EN visitor previously shared the Arabic title.
 * Falls back to Arabic (the product's primary market).
 */
export async function generateMetadata(): Promise<Metadata> {
  const saved = (await cookies()).get("wasil_lang")?.value;
  const lang: "ar" | "en" = saved === "en" ? "en" : "ar";
  const m = META[lang];
  return {
    metadataBase: new URL(SITE_URL),
    title: m.title,
    description: m.description,
    keywords: [...m.keywords],
    alternates: { canonical: "/" },
    openGraph: {
      type: "website",
      siteName: "Wasil AI",
      url: "/",
      title: m.title,
      description: m.description,
      locale: m.ogLocale,
      images: [{ url: "/og.png", width: 1200, height: 630, alt: "Wasil AI" }],
    },
    twitter: {
      card: "summary_large_image",
      title: m.title,
      description: m.description,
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
  const lang: "ar" | "en" = saved === "en" ? "en" : "ar";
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
