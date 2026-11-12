"use client";
import * as React from "react";
import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";

// Route error boundary renders outside the I18nProvider — copy is inline and
// the language follows document.dir (authoritative: SSR layout + i18n effect).
const COPY = {
  ar: {
    title: "حدث خطأ غير متوقع",
    desc: "حدث خطأ أثناء عرض الصفحة — أعد المحاولة، وإن استمر تواصل مع الدعم.",
    digestLabel: "رمز الخطأ",
    retry: "حاول مجددًا",
  },
  en: {
    title: "Something went wrong",
    desc: "An error occurred while rendering this page — try again, or contact support if it persists.",
    digestLabel: "Error code",
    retry: "Try again",
  },
} as const;

export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  // Start on the SSR default (ar) and correct after mount — keeps hydration
  // markup stable; saved-EN users see the swap within one frame.
  const [lang, setLang] = React.useState<"ar" | "en">("ar");
  React.useEffect(() => {
    setLang(document.documentElement.dir === "ltr" ? "en" : "ar");
  }, []);
  // Optional error tracking — inert unless NEXT_PUBLIC_SENTRY_DSN is set.
  React.useEffect(() => {
    if (!process.env.NEXT_PUBLIC_SENTRY_DSN) return;
    import("@sentry/nextjs")
      .then((Sentry) => {
        Sentry.init({ dsn: process.env.NEXT_PUBLIC_SENTRY_DSN });
        Sentry.captureException(error);
      })
      .catch(() => {});
  }, [error]);
  const c = COPY[lang];
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-2 bg-background px-4 text-center">
      <span className="mb-2 flex size-12 items-center justify-center rounded-2xl bg-destructive/10 text-destructive">
        <AlertTriangle className="size-6" aria-hidden />
      </span>
      <h1 className="text-lg font-bold">{c.title}</h1>
      <p className="max-w-sm text-sm text-muted-foreground">{c.desc}</p>
      {error.digest ? (
        <p className="text-xs tabular-nums text-muted-foreground">
          {c.digestLabel}: <span dir="ltr">{error.digest}</span>
        </p>
      ) : null}
      <Button className="mt-3" onClick={reset}>
        {c.retry}
      </Button>
    </main>
  );
}
