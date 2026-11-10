"use client";
import * as React from "react";

// Global error boundary replaces the entire document (root layout is not
// rendered) — it must render its own <html>/<body> and cannot rely on
// globals.css/Tailwind or the i18n provider, so copy is inline and styling is
// minimal inline CSS.
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const [lang, setLang] = React.useState<"ar" | "en">("ar");
  React.useEffect(() => {
    setLang(document.documentElement.dir === "ltr" ? "en" : "ar");
  }, []);
  // Optional error tracking — inert unless NEXT_PUBLIC_SENTRY_DSN is set
  // (lazy-capture pattern of src/app/error.tsx; global-error replaces the
  // whole document, so the dynamic import also runs Sentry.init itself).
  React.useEffect(() => {
    if (!process.env.NEXT_PUBLIC_SENTRY_DSN) return;
    import("@sentry/nextjs")
      .then((Sentry) => {
        Sentry.init({ dsn: process.env.NEXT_PUBLIC_SENTRY_DSN });
        Sentry.captureException(error);
      })
      .catch(() => {});
  }, [error]);
  const ar = lang === "ar";
  return (
    <html lang={ar ? "ar" : "en"} dir={ar ? "rtl" : "ltr"} suppressHydrationWarning>
      <body style={{ margin: 0, background: "#fff", color: "#1a1a1a" }}>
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
            fontFamily: "system-ui, 'IBM Plex Sans Arabic', sans-serif",
          }}
        >
          <p style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>{ar ? "حدث خطأ غير متوقع" : "Something went wrong"}</p>
          <p style={{ margin: 0, fontSize: 14, opacity: 0.7 }}>
            {ar ? "أعد المحاولة، وإن استمر الخطأ تواصل مع الدعم." : "Try again — if the error persists, contact support."}
          </p>
          {error.digest ? (
            <p style={{ margin: 0, fontSize: 12, opacity: 0.6, direction: "ltr", fontVariantNumeric: "tabular-nums" }}>
              {error.digest}
            </p>
          ) : null}
          <button
            onClick={reset}
            style={{
              marginTop: 12,
              padding: "10px 20px",
              minHeight: 44,
              borderRadius: 8,
              border: "1px solid rgba(0,0,0,0.2)",
              background: "#1a1a1a",
              color: "#fff",
              fontSize: 14,
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            {ar ? "حاول مجددًا" : "Try again"}
          </button>
        </main>
      </body>
    </html>
  );
}
