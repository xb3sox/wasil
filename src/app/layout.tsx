import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import "./globals.css";
import { Toaster } from "@/components/ui/toaster";
import { WIDGET_DEFAULT_COLOR } from "@/lib/widget-brand";

// Keep in sync with the landing hero copy (src/lib/i18n/dicts/marketing.ts —
// heroTitle1/heroTitle2/heroSub); the dict is a client module, so the server
// metadata mirrors the strings here.
const META = {
  ar: {
    title: "واصل AI — Wasil AI | موظفون أذكياء يخدمون عملاءك 24/7",
    description:
      "منصة سعودية أولًا لإنشاء وكلاء أذكياء يردون على عملائك بالعربية والإنجليزية، يجمعون العملاء المحتملين، يحجزون المواعيد، ويعملون عبر موقعك وواتساب.",
    keywords: ["واصل", "Wasil AI", "ذكاء اصطناعي", "chatbot", "السعودية", "واتساب", "خدمة عملاء"],
  },
  en: {
    title: "Wasil AI — Hire an AI employee that serves your customers 24/7",
    description:
      "It answers your customers' questions from your own knowledge, captures leads, takes appointment requests, and hands over to your team when needed — on your website and WhatsApp.",
    keywords: ["Wasil AI", "AI agent", "chatbot", "Saudi Arabia", "WhatsApp", "customer service", "Arabic AI"],
  },
} as const;

/**
 * Metadata follows the saved UI language (wasil_lang cookie, same source as
 * the lang/dir on <html>) — an EN visitor previously shared the Arabic title.
 * Falls back to Arabic (the product's primary market).
 */
export async function generateMetadata(): Promise<Metadata> {
  const saved = (await cookies()).get("wasil_lang")?.value;
  const lang: "ar" | "en" = saved === "en" ? "en" : "ar";
  return {
    title: META[lang].title,
    description: META[lang].description,
    keywords: [...META[lang].keywords],
    icons: { icon: "/logo.svg" },
  };
}

export const viewport: Viewport = {
  themeColor: WIDGET_DEFAULT_COLOR,
  width: "device-width",
  initialScale: 1,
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
    <html lang={lang} dir={lang === "ar" ? "rtl" : "ltr"} suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@300;400;500;600;700&family=Inter:wght@400;500;600;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="antialiased">
        {children}
        <Toaster />
      </body>
    </html>
  );
}
