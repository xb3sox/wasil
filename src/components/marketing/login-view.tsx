"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Check, MailCheck } from "lucide-react";
import { toast } from "sonner";
import { AuthPanel, type AuthDeepLink } from "@/components/app/auth-panel";
import { BrandMark } from "@/components/shared/brand-mark";
import { Button } from "@/components/ui/button";
import { api, errorMessage } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { currentYear } from "./sections/shared";

/** Auth image-panel copy — no new claims: the statement condenses the hero
 *  (24/7 AI employee + bilingual), the trust row reuses the landing trio. */
const trustKeys = ["landing.trustReady", "landing.trustBilingual", "landing.capHandoff"] as const;

/**
 * The dedicated auth page (ISSUE-050), rebuilt on the official shadcn
 * login-03 / signup-03 split-screen pattern (Wave P23): a full-bleed brand
 * image (public/media/auth-bg.png — warm desert-dune abstract) under a quiet
 * scrim on one side, the form card on the other. Mobile collapses the image
 * to a compact top band so the form stays primary; the grid mirrors for free
 * in RTL (column order follows the writing direction — Arabic puts the form
 * on the right, the image on the left).
 *
 * Image-side contrast (WCAG AA) is engineered, not assumed: the scrim stack
 * (uniform black/55 + a top/bottom V-gradient) was measured against the
 * actual per-zone luminance of auth-bg.png — brand row ≈4.9:1, statement
 * ≈3.2:1 (large bold text), trust strip ≈12:1. The neutral black scrim +
 * white text are a documented exception to the token law (same class as the
 * share-page D21-3 exemption): theme tokens cannot guarantee contrast over
 * a fixed image, and the overlay must not flip with dark mode.
 */
export function LoginView({ deepLink }: { deepLink: AuthDeepLink }) {
  const { t, dir, lang, setLang } = useI18n();
  const router = useRouter();

  // A signed-in visitor has no business on /login — send them to the app.
  // EXCEPT when they arrived with an invite token (ISSUE-107): the common
  // multi-tenant case is an invitee who ALREADY has an account, and the old
  // behavior dropped the token on the floor (silent redirect). They now get
  // an accept card instead.
  const { data: me } = useQuery({
    queryKey: ["me"],
    queryFn: () => api.auth.me(),
    staleTime: 60_000,
  });
  const signedIn = Boolean(me?.user);
  const inviteToken = deepLink.invite;
  const [acceptState, setAcceptState] = React.useState<"idle" | "busy" | "done">("idle");
  const [acceptError, setAcceptError] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (signedIn && !inviteToken) router.replace("/");
  }, [signedIn, inviteToken, router]);

  const acceptInvite = async () => {
    if (!inviteToken || acceptState === "busy") return;
    setAcceptState("busy");
    setAcceptError(null);
    try {
      const res = await api.team.accept(inviteToken);
      setAcceptState("done");
      toast.success(t("auth.inviteAccepted"), { description: res.orgName || undefined });
      setTimeout(() => router.replace("/"), 900);
    } catch (err) {
      setAcceptState("idle");
      setAcceptError(errorMessage(err));
    }
  };

  return (
    <div className="grid min-h-dvh lg:grid-cols-2">
      {/* ── Form column ─────────────────────────────────────────────── */}
      <div className="relative flex flex-col">
        {/* Mobile brand band (<lg) — the desktop image panel collapses to a
            compact full-bleed strip above the form. Same brand content as the
            panel (mark + name + statement + trust row), bottom-aligned over a
            bottom-heavy scrim; min-h-44 floors it so one-line locales still
            read as a composed band at 390px. Form stays primary below it. */}
        <div className="relative min-h-44 shrink-0 overflow-hidden text-white lg:hidden">
          <img
            src="/media/auth-bg.png"
            alt=""
            aria-hidden
            decoding="async"
            className="absolute inset-0 size-full object-cover"
          />
          {/* Neutral scrim over imagery — see the file header for the
              documented token-law exception and the measured AA margins. */}
          <div aria-hidden className="absolute inset-0 bg-black/55" />
          <div aria-hidden className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/40 to-transparent" />
          <div className="relative flex flex-col justify-end gap-2.5 p-5 pb-6 sm:px-8">
            <div className="flex items-center gap-2.5">
              <BrandMark size={32} rounded="rounded-lg" />
              <p className="text-lg font-bold tracking-tight rtl:tracking-normal">{t("brand")}</p>
            </div>
            <p className="max-w-md text-pretty text-sm leading-relaxed">{t("authfix.panelLine")}</p>
            <ul className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs font-medium">
              {trustKeys.map((key) => (
                <li key={key} className="flex items-center gap-1.5">
                  <Check className="size-3.5 shrink-0" aria-hidden />
                  {t(key)}
                </li>
              ))}
            </ul>
          </div>
        </div>

        <header className="flex items-center justify-between gap-2 px-4 pt-6 sm:px-8">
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
            {/* Kit Button ghost — same grammar as the site-header's language
                toggle (the identical control on the landing surface); local
                text-muted-foreground keeps the quiet header-row hierarchy. */}
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setLang(lang === "ar" ? "en" : "ar")}
              aria-label={`${t("landing.langBtn")} — ${t("landing.a11yLang")}`}
              className="h-11 px-2 text-sm font-bold text-muted-foreground"
            >
              {t("landing.langBtn")}
            </Button>
            {/* Brand home link — desktop only: below lg the band directly
                above already carries the mark (a second one within ~180px
                read as duplication), and the back link still goes home. */}
            <Link
              href="/"
              className="hidden rounded-lg focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 lg:inline-flex"
              aria-label={t("brand")}
            >
              <BrandMark size={32} rounded="rounded-lg" />
            </Link>
          </div>
        </header>

        <main className="flex flex-1 items-center justify-center px-4 py-8 sm:px-8">
          {/* The card: native page scroll on every viewport — no max-h
              container, no overscroll chaining, nothing to clip. Flat by
              law — border + bg-card carry it. */}
          <div className="w-full max-w-md">
            <div className="rounded-2xl border bg-card p-8">
              {signedIn && inviteToken ? (
                // Signed-in invitee (ISSUE-107): accept with one click — the
                // token is consumed server-side with the same email-binding
                // rule as registration (a forwarded token cannot grant access).
                <div className="flex flex-col items-center gap-4 text-center">
                  <span className="flex size-12 items-center justify-center rounded-full bg-primary/10 text-primary">
                    <MailCheck className="size-6" aria-hidden />
                  </span>
                  <div>
                    <h2 className="text-lg font-bold tracking-tight rtl:tracking-normal">{t("auth.inviteTitle")}</h2>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {t("auth.inviteSignedInAs")} <span dir="ltr" className="font-medium text-foreground">{me?.user?.email}</span>
                    </p>
                  </div>
                  {acceptError ? (
                    <p className="text-sm text-destructive" role="alert">{acceptError}</p>
                  ) : null}
                  {acceptState === "done" ? (
                    <p className="text-sm font-medium text-success" role="status">{t("auth.inviteAccepted")}</p>
                  ) : (
                    <Button
                      onClick={() => void acceptInvite()}
                      disabled={acceptState === "busy"}
                      className="min-h-11 w-full px-4 font-semibold sm:h-10"
                    >
                      {t("auth.inviteAcceptCta")}
                    </Button>
                  )}
                </div>
              ) : (
                <AuthPanel deepLink={deepLink} />
              )}
              {/* Legal micro-links — the terms/privacy entry points sat one
                  click deeper than every other marketing surface; a quiet row
                  under the submit area fixes reach without adding noise.
                  QA S4: text-xs raw links measured ~16px tall — py-2 + min-h-11
                  gives each a 44px touch target while -mx-2/px-2 keeps the
                  visual position and the ring a shape to hug. */}
              <div className="mt-5 flex items-center justify-center gap-4 text-xs text-muted-foreground">
                <Link
                  href="/legal/terms"
                  className="-mx-2 inline-flex min-h-11 items-center rounded-sm px-2 py-2 underline-offset-4 transition-colors hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
                >
                  {t("landing.footerTerms")}
                </Link>
                <span aria-hidden>·</span>
                <Link
                  href="/legal/privacy"
                  className="-mx-2 inline-flex min-h-11 items-center rounded-sm px-2 py-2 underline-offset-4 transition-colors hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
                >
                  {t("landing.footerPrivacy")}
                </Link>
              </div>
            </div>
          </div>
        </main>

        <footer className="px-4 pb-6 text-center text-xs text-muted-foreground sm:px-8">
          {/* suppressHydrationWarning: the year can roll over between SSR and
              hydration on Dec 31 (QA-21). */}
          <span dir={dir === "rtl" ? "rtl" : "ltr"} suppressHydrationWarning>© {currentYear()} {t("brand")}</span>
        </footer>
      </div>

      {/* ── Brand image panel (≥lg) — full-bleed desert-dune abstract under
          a quiet scrim. aria-hidden like the flat aside it replaces: the
          visible text is parallel branding, and an invisible heading would
          pollute the document outline while never being announced
          (heading-order hygiene, WAVE-F); on <lg the mobile band carries the
          same content as real AT-visible markup. */}
      <aside
        aria-hidden
        className="relative hidden flex-col justify-between overflow-hidden p-10 text-white lg:flex"
      >
        <img
          src="/media/auth-bg.png"
          alt=""
          decoding="async"
          className="absolute inset-0 size-full object-cover"
        />
        {/* Scrim stack (see file header): uniform base + V-gradient that
            deepens only where text lives — the middle stays open so the
            dunes read through. */}
        <div aria-hidden className="absolute inset-0 bg-black/55" />
        <div aria-hidden className="absolute inset-0 bg-gradient-to-b from-black/75 via-transparent to-black/80" />

        {/* Brand row — the landing's identity grammar (mark + name + badge)
            over a translucent chip, mirroring the old flat aside. */}
        <div className="relative flex items-center gap-3">
          <span className="flex size-12 items-center justify-center rounded-xl bg-white/10 ring-1 ring-white/15">
            <BrandMark size={36} rounded="rounded-lg" />
          </span>
          <div className="leading-tight">
            <p className="text-lg font-bold tracking-tight rtl:tracking-normal">{t("brand")}</p>
            <p className="mt-0.5 text-sm">{t("landing.heroBadge")}</p>
          </div>
        </div>

        {/* One-line positioning statement — a <p>, not an <h2> (the aside is
            aria-hidden; the form card owns the page's h1). */}
        <p className="relative max-w-md text-balance text-2xl font-bold leading-snug xl:text-3xl">
          {t("authfix.panelLine")}
        </p>

        {/* Trust strip — same trio the old auth panel surfaced. */}
        <ul className="relative flex flex-wrap gap-x-6 gap-y-2.5">
          {trustKeys.map((key) => (
            <li key={key} className="flex items-center gap-2 text-sm font-medium">
              <span className="flex size-5 items-center justify-center rounded-full bg-white/15">
                <Check className="size-3" aria-hidden />
              </span>
              {t(key)}
            </li>
          ))}
        </ul>
      </aside>
    </div>
  );
}
