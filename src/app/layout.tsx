import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import "./globals.css";
import { Toaster } from "@/components/ui/toaster";

export const metadata: Metadata = {
  title: "واصل AI — Wasil AI | موظفون أذكياء يخدمون عملاءك 24/7",
  description:
    "منصة سعودية أولًا لإنشاء وكلاء أذكياء يردون على عملائك بالعربية والإنجليزية، يجمعون العملاء المحتملين، يحجزون المواعيد، ويعملون عبر موقعك وواتساب.",
  keywords: ["واصل", "Wasil AI", "ذكاء اصطناعي", "chatbot", "السعودية", "واتساب", "خدمة عملاء"],
  icons: { icon: "/logo.svg" },
};

export const viewport: Viewport = {
  themeColor: "#0f766e",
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
