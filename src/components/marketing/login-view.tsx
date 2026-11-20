"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, MailCheck } from "lucide-react";
import { toast } from "sonner";
import { AuthPanel, type AuthDeepLink } from "@/components/app/auth-panel";
import { BrandMark } from "@/components/shared/brand-mark";
import { api, errorMessage } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { currentYear } from "./sections/shared";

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

  // Trust bullets mirror the hero's promise — same strings, no new copy.
  const trustKeys = ["landing.trustReady", "landing.trustBilingual", "landing.capHandoff"] as const;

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
              aria-label={`${t("landing.langBtn")} — ${t("landing.a11yLang")}`}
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
          <div className="w-full max-w-md">
            <div className="rounded-2xl border bg-card p-8 shadow-lg shadow-primary/10 ring-1 ring-border/60">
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
                    <button
                      type="button"
                      onClick={() => void acceptInvite()}
                      disabled={acceptState === "busy"}
                      className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-60 sm:min-h-10"
                    >
                      {t("auth.inviteAcceptCta")}
                    </button>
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
            {/* Mobile brand strip — the brand column (aside) is desktop-only,
                  so <lg the page had zero brand presence beyond the tiny
                  header mark; a compact strip echoes the hero promise. */}
            <div className="mt-6 flex flex-col items-center gap-3 lg:hidden">
              <BrandMark size={28} rounded="rounded-lg" />
              <ul className="flex flex-wrap items-center justify-center gap-2">
                {trustKeys.map((key) => (
                  <li
                    key={key}
                    className="flex items-center gap-1.5 rounded-full border border-border/60 bg-card/60 px-3 py-1.5 text-xs font-semibold text-muted-foreground"
                  >
                    <svg viewBox="0 0 12 12" className="size-2.5 fill-none stroke-primary stroke-2" aria-hidden>
                      <path d="M2 6.5 4.8 9 10 3.5" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                    {t(key)}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </main>

        <footer className="text-center text-xs text-muted-foreground">
          {/* suppressHydrationWarning: the year can roll over between SSR and
              hydration on Dec 31 (QA-21). */}
          <span dir={dir === "rtl" ? "rtl" : "ltr"} suppressHydrationWarning>© {currentYear()} {t("brand")}</span>
        </footer>
      </div>

      {/* Brand column — desktop only, pure token styling (no images). */}
      <aside
        aria-hidden
        className="relative hidden flex-col justify-between overflow-hidden bg-primary p-10 text-primary-foreground lg:flex"
      >
        {/* Soft glow — subtle depth without a bitmap. Token-safe alphas:
            primary-foreground is the guaranteed contrast partner of this
            solid primary surface, in both themes (raw white/black alphas
            inverted in dark mode). */}
        <div className="pointer-events-none absolute -end-24 -top-24 size-96 rounded-full bg-primary-foreground/10 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-32 -start-16 size-[28rem] rounded-full bg-primary-foreground/10 blur-3xl" />

        <div className="relative flex items-center gap-3">
          <span className="flex size-11 items-center justify-center rounded-xl bg-primary-foreground/15">
            <BrandMark size={40} rounded="rounded-lg" className="shadow-sm" />
          </span>
          <div className="leading-tight">
            <p className="text-base font-bold">{t("brand")}</p>
            <p className="text-sm text-primary-foreground/90">{t("landing.heroBadge")}</p>
          </div>
        </div>

        <div className="relative max-w-md">
          {/* A <p>, not an <h2>: the aside is aria-hidden, so an invisible
              heading inside it would pollute the document outline while never
              being announced (heading-order hygiene, WAVE-F). */}
          <p className="text-balance text-2xl font-bold leading-snug">
            {t("landing.heroTitle1")} <span className="text-primary-foreground/90">{t("landing.heroTitle2")}</span>
          </p>
          <p className="mt-4 text-pretty leading-relaxed text-primary-foreground/85">{t("landing.heroSub")}</p>
          <ul className="mt-8 flex flex-wrap gap-x-6 gap-y-2">
            {trustKeys.map((key) => (
              <li key={key} className="flex items-center gap-1.5 text-sm font-medium text-primary-foreground/90">
                <span className="flex size-5 items-center justify-center rounded-full bg-primary-foreground/15" aria-hidden>
                  <svg viewBox="0 0 12 12" className="size-2.5 fill-none stroke-current stroke-2" aria-hidden>
                    <path d="M2 6.5 4.8 9 10 3.5" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </span>
                {t(key)}
              </li>
            ))}
          </ul>
        </div>

        <p className="relative text-xs text-primary-foreground/85">{t("landing.trustNoCode")}</p>
      </aside>
    </div>
  );
}
