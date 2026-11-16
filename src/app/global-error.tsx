"use client";
import * as React from "react";

// Global error boundary replaces the entire document (root layout is not
// rendered) — it must render its own <html>/<body> and cannot rely on
// globals.css/Tailwind or the i18n provider, so copy is inline and styling is
// minimal inline CSS.
//
// Dark-mode support (WAVE-F): this boundary used to hardcode a light palette,
// so dark-mode users got a blinding white flash on the worst brand surface.
// prefers-color-scheme drives the palette; the retry button carries the inline
// brand teal (#0A7F7F — the same stop BrandMark's gradient uses) so the
// failure state stays recognizably Wasil even with the whole app shell down.
type Palette = {
  bg: string;
  text: string;
  muted: string;
  border: string;
  link: string;
};

const LIGHT: Palette = {
  bg: "#ffffff",
  text: "#1a1a1a",
  muted: "rgba(26,26,26,0.65)",
  border: "rgba(0,0,0,0.14)",
  link: "#0A7F7F",
};

const DARK: Palette = {
  bg: "#141517",
  text: "#ececec",
  muted: "rgba(236,236,236,0.62)",
  border: "rgba(255,255,255,0.16)",
  link: "#3fb3b3",
};

export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const [lang, setLang] = React.useState<"ar" | "en">("ar");
  React.useEffect(() => {
    setLang(document.documentElement.dir === "ltr" ? "en" : "ar");
  }, []);
  // Palette follows prefers-color-scheme live; the boundary renders
  // client-side only (never SSR'd), so reading matchMedia in the initializer
  // is safe — there is no hydration pass to diverge from.
  const [dark, setDark] = React.useState<boolean>(() => {
    if (typeof window === "undefined" || !window.matchMedia) return false;
    return window.matchMedia("(prefers-color-scheme: dark)").matches;
  });
  React.useEffect(() => {
    if (!window.matchMedia) return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = (e: MediaQueryListEvent) => setDark(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  // Optional error tracking — inert unless NEXT_PUBLIC_SENTRY_DSN is set
  // (lazy-capture pattern of src/app/error.tsx; global-error replaces the
  // whole document, so the dynamic import also runs Sentry.init itself).
  React.useEffect(() => {
    if (!process.env.NEXT_PUBLIC_SENTRY_DSN) return;
    import("@sentry/nextjs")
      .then((Sentry) => {
        Sentry.init({ dsn: process.env.NEXT_PUBLIC_SENTRY_DSN, release: process.env.NEXT_PUBLIC_SENTRY_RELEASE });
        Sentry.captureException(error);
      })
      .catch(() => {});
  }, [error]);
  const ar = lang === "ar";
  const p = dark ? DARK : LIGHT;
  // Matches the app font stack (layout.tsx loads IBM Plex Sans Arabic + Inter).
  const fontStack = "'IBM Plex Sans Arabic', Inter, system-ui, -apple-system, sans-serif";
  return (
    <html lang={ar ? "ar" : "en"} dir={ar ? "rtl" : "ltr"} suppressHydrationWarning>
      <head>
        {/* Hover/focus states for the inline-styled controls — inline styles
            cannot express :hover, and this boundary cannot load Tailwind. */}
        <style dangerouslySetInnerHTML={{ __html: `.ge-cta:hover{background:#0c8f8c!important}.ge-cta:active{transform:translateY(1px)}.ge-anchor:hover{text-decoration:underline}.ge-cta:focus-visible,.ge-anchor:focus-visible{outline:2px solid ${p.link};outline-offset:2px}` }} />
      </head>
      <body style={{ margin: 0, background: p.bg, color: p.text }}>
        <main
          style={{
            minHeight: "100dvh",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: 8,
            padding: 24,
            textAlign: "center",
            fontFamily: fontStack,
          }}
        >
          <p style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>{ar ? "حدث خطأ غير متوقع" : "Something went wrong"}</p>
          <p style={{ margin: 0, fontSize: 14, color: p.muted }}>
            {ar ? "أعد المحاولة، وإن استمر الخطأ تواصل مع الدعم." : "Try again — if the error persists, contact support."}
          </p>
          {error.digest ? (
            // Digest label mirrors src/app/error.tsx so both boundaries read
            // the same when a report is copied out.
            <p style={{ margin: 0, fontSize: 12, color: p.muted, fontVariantNumeric: "tabular-nums" }}>
              {ar ? "رمز الخطأ" : "Error code"}:{" "}
              <span dir="ltr" style={{ direction: "ltr", fontVariantNumeric: "tabular-nums" }}>
                {error.digest}
              </span>
            </p>
          ) : null}
          <button
            onClick={reset}
            className="ge-cta"
            style={{
              marginTop: 12,
              padding: "10px 20px",
              minHeight: 44,
              borderRadius: 9999,
              border: "none",
              background: "#0A7F7F",
              color: "#ffffff",
              fontSize: 14,
              fontWeight: 600,
              cursor: "pointer",
              transition: "background 150ms ease, transform 150ms ease",
            }}
          >
            {ar ? "حاول مجددًا" : "Try again"}
          </button>
          {/* Secondary paths — plain anchors: the shell is down, so Next's
              client router is not a safe assumption here. */}
          <div style={{ marginTop: 12, display: "flex", alignItems: "center", justifyContent: "center", gap: 16, fontSize: 13 }}>
            <a href="/" className="ge-anchor" style={{ color: p.link, textDecoration: "none", fontWeight: 600 }}>
              {ar ? "العودة للرئيسية" : "Back to home"}
            </a>
            <span aria-hidden style={{ color: p.border }}>
              |
            </span>
            <a href="mailto:support@wasil.ai" className="ge-anchor" style={{ color: p.link, textDecoration: "none", fontWeight: 600 }}>
              {ar ? "راسل الدعم" : "Email support"}
            </a>
          </div>
        </main>
      </body>
    </html>
  );
}
