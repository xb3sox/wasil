import type { Metadata, Viewport } from "next";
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

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ar" dir="rtl" suppressHydrationWarning>
      <head>
        {/* Pre-paint direction: restore saved language before first paint so
            EN users don't get an RTL flash followed by a hydration flip. */}
        <script
          dangerouslySetInnerHTML={{
            __html: `try{var l=localStorage.getItem("wasil_lang");if(l==="en"){document.documentElement.lang="en";document.documentElement.dir="ltr"}}catch(e){}`,
          }}
        />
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
