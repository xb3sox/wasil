"use client";
import * as React from "react";
import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { BrandMark } from "@/components/shared/brand-mark";

// Route error boundary renders outside the I18nProvider — copy is inline and
// the language follows document.dir (authoritative: SSR layout + i18n effect).
const COPY = {
  ar: {
    title: "حدث خطأ غير متوقع",
    desc: "حدث خطأ أثناء عرض الصفحة — أعد المحاولة، وإن استمر تواصل مع الدعم.",
    digestLabel: "رمز الخطأ",
    retry: "حاول مجددًا",
    backHome: "العودة للرئيسية",
    support: "راسل الدعم",
  },
  en: {
    title: "Something went wrong",
    desc: "An error occurred while rendering this page — try again, or contact support if it persists.",
    digestLabel: "Error code",
    retry: "Try again",
    backHome: "Back home",
    support: "Email support",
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
        Sentry.init({ dsn: process.env.NEXT_PUBLIC_SENTRY_DSN, release: process.env.NEXT_PUBLIC_SENTRY_RELEASE });
        Sentry.captureException(error);
      })
      .catch(() => {});
  }, [error]);
  const c = COPY[lang];
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-2 bg-background px-4 text-center">
      {/* Brand anchor — the boundary used to open with an anonymous warning
          chip; the platform mark keeps the failure state on-brand (WAVE-F). */}
      <BrandMark size={48} rounded="rounded-2xl" className="mb-3" />
      <span className="flex size-12 items-center justify-center rounded-2xl bg-destructive/10 text-destructive">
        <AlertTriangle className="size-6" aria-hidden />
      </span>
      {/* role="alert": the copy region announces assertively on render so SR
          users don't land on a silently repainted page (WAVE-F). */}
      <div role="alert" className="flex flex-col items-center gap-2">
        <h1 className="text-lg font-bold">{c.title}</h1>
        <p className="max-w-sm text-sm text-muted-foreground">{c.desc}</p>
        {error.digest ? (
          <p className="text-xs tabular-nums text-muted-foreground">
            {c.digestLabel}: <span dir="ltr">{error.digest}</span>
          </p>
        ) : null}
      </div>
      {/* Pill geometry + autoFocus: the retry is the first thing keyboard and
          SR users reach after the alert (WAVE-F). */}
      <Button className="mt-3 rounded-full px-6" onClick={reset} autoFocus>
        {c.retry}
      </Button>
      {/* Secondary paths — quiet links, same real addresses the rest of the
          product uses (support@wasil.ai). */}
      <div className="mt-2 flex items-center gap-4 text-sm">
        <Link
          href="/"
          className="rounded-sm font-semibold text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
        >
          {c.backHome}
        </Link>
        <span aria-hidden className="text-border">
          |
        </span>
        <a
          href="mailto:support@wasil.ai"
          className="rounded-sm font-semibold text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
        >
          {c.support}
        </a>
      </div>
    </main>
  );
}
