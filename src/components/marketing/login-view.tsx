"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import { AuthPanel, type AuthDeepLink } from "@/components/app/auth-panel";
import { BrandMark } from "@/components/shared/brand-mark";
import { api } from "@/lib/api";
import { useI18n } from "@/lib/i18n";

/**
 * The dedicated auth page (ISSUE-050): a quiet, focused surface — form card
 * on the inline side, brand/value panel on the far side (desktop only).
 * Mobile is a single centered column with native page scroll, which removes
 * the whole class of dialog-clipping bugs the inline modal needed patches
 * for. Already-signed-in visitors are redirected into the app.
 */
export function LoginView({ deepLink }: { deepLink: AuthDeepLink }) {
  const { t, dir, lang, setLang } = useI18n();
  const router = useRouter();

  // A signed-in visitor has no business on /login — send them to the app.
  // The me query is cheap and cached; while it loads we render the form
  // (no spinner wall — if the session turns out to exist, the redirect
  // fires immediately after).
  const { data: me } = useQuery({
    queryKey: ["me"],
    queryFn: () => api.auth.me(),
    staleTime: 60_000,
  });
  const signedIn = Boolean(me?.user);
  React.useEffect(() => {
    if (signedIn) router.replace("/");
  }, [signedIn, router]);

  // Trust bullets mirror the hero's promise — same strings, no new copy.
  const trustKeys = ["landing.trustReady", "landing.trustBilingual", "landing.trustHandoff"] as const;

  return (
    <div className="grid min-h-dvh lg:grid-cols-2">
      {/* Form column */}
      <div className="relative flex flex-col px-4 py-6 sm:px-8">
        <header className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1">
            <Link
              href="/"
              className="inline-flex min-h-11 items-center gap-2 rounded-lg px-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
            >
              {/* ArrowLeft + flip-rtl: a "back to site" affordance points back
                  (left) in LTR and mirrors (right) in RTL. The previous
                  ArrowRight + rotate-180 composition nulled out to a no-op
                  (QA-08 / DS-16). */}
              <ArrowLeft className="size-4 flip-rtl" aria-hidden />
              {t("auth.backToSite")}
            </Link>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setLang(lang === "ar" ? "en" : "ar")}
              aria-label={t("a11y.switchLang")}
              className="inline-flex min-h-11 items-center rounded-lg px-2 text-sm font-bold text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
            >
              {t("landing.langBtn")}
            </button>
            <Link href="/" className="rounded-lg focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50" aria-label={t("brand")}>
              <BrandMark size={32} rounded="rounded-lg" />
            </Link>
          </div>
        </header>

        <main className="flex flex-1 items-center justify-center py-8">
          {/* The card: native page scroll on every viewport — no max-h
              container, no overscroll chaining, nothing to clip. */}
          <div className="w-full max-w-md rounded-2xl border bg-card p-6 shadow-sm sm:p-7">
            <AuthPanel deepLink={deepLink} />
          </div>
        </main>

        <footer className="text-center text-xs text-muted-foreground">
          {/* suppressHydrationWarning: the year can roll over between SSR and
              hydration on Dec 31 (QA-21). */}
          <span dir={dir === "rtl" ? "rtl" : "ltr"} suppressHydrationWarning>© {new Date().getFullYear()} Wasil AI</span>
        </footer>
      </div>

      {/* Brand column — desktop only, pure token styling (no images). */}
      <aside
        aria-hidden
        className="relative hidden flex-col justify-between overflow-hidden bg-primary p-10 text-primary-foreground lg:flex"
      >
        {/* Soft glow — subtle depth without a bitmap. */}
        <div className="pointer-events-none absolute -end-24 -top-24 size-96 rounded-full bg-white/10 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-32 -start-16 size-[28rem] rounded-full bg-black/10 blur-3xl" />

        <div className="relative flex items-center gap-3">
          <span className="flex size-11 items-center justify-center rounded-xl bg-white/15">
            <BrandMark size={40} rounded="rounded-lg" className="shadow-sm" />
          </span>
          <div className="leading-tight">
            <p className="text-base font-bold">Wasil AI</p>
            <p className="text-sm text-primary-foreground/90">{t("landing.heroBadge")}</p>
          </div>
        </div>

        <div className="relative max-w-md">
          <h2 className="text-balance text-3xl font-bold leading-snug">
            {t("landing.heroTitle1")} <span className="text-primary-foreground/90">{t("landing.heroTitle2")}</span>
          </h2>
          <p className="mt-4 text-pretty leading-relaxed text-primary-foreground/85">{t("landing.heroSub")}</p>
          <ul className="mt-8 flex flex-wrap gap-x-6 gap-y-2">
            {trustKeys.map((key) => (
              <li key={key} className="flex items-center gap-1.5 text-sm font-medium text-primary-foreground/90">
                <span className="flex size-5 items-center justify-center rounded-full bg-white/15" aria-hidden>
                  <svg viewBox="0 0 12 12" className="size-2.5 fill-none stroke-current stroke-2" aria-hidden>
                    <path d="M2 6.5 4.8 9 10 3.5" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </span>
                {t(key)}
              </li>
            ))}
          </ul>
        </div>

        <p className="relative text-xs text-primary-foreground/70">{t("landing.trustNoCode")}</p>
      </aside>
    </div>
  );
}
