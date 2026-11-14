"use client";
// Landing root — composes the header, hero, all sections, and footer. The
// auth surface is a dedicated /login page (ISSUE-050 decision): every CTA
// routes there, and legacy deep links (?reset / ?invite / ?verified from
// emails sent before the migration) forward with their params intact.

import * as React from "react";
import { useRouter } from "next/navigation";
import { Hero } from "./hero";
import { SiteHeader } from "./site-header";
import { FactsBand } from "./sections/facts-band";
import { TrustStrip } from "./sections/trust-strip";
import { Features } from "./sections/features";
import { HowItWorks } from "./sections/how-it-works";
import { Solutions } from "./sections/solutions";
import { Comparison } from "./sections/comparison";
import { Capabilities } from "./sections/capabilities";
import { Pricing } from "./sections/pricing";
import { Faq } from "./sections/faq";
import { FinalCta } from "./sections/final-cta";
import { SiteFooter } from "./sections/site-footer";
import { useI18n } from "@/lib/i18n";

export function Landing() {
  const { t } = useI18n();
  const router = useRouter();

  // "Sign in" → /login; "Start free" preselects the sign-up mode so new
  // visitors never land on the wrong form and hunt for the toggle.
  const openAuth = React.useCallback(
    (intent?: "signup") => router.push(intent === "signup" ? "/login?mode=signup" : "/login"),
    [router],
  );

  // Legacy deep-link shim: reset/invite/verified links generated before the
  // dedicated page existed point at "/". Forward them to /login with their
  // params — replace (not push) so the intermediate landing hop never
  // becomes a back-button trap. Fresh links are generated with /login
  // directly; this shim only serves already-delivered emails.
  React.useEffect(() => {
    try {
      const sp = new URLSearchParams(window.location.search);
      if (sp.get("invite") || sp.get("reset") || sp.get("verified")) {
        router.replace(`/login${window.location.search}`);
      }
    } catch {
      /* no window (SSR guard) — ignore */
    }
  }, [router]);

  return (
    <div className="flex min-h-dvh flex-col bg-background overflow-x-clip">
      {/* Skip link — first focusable element, visible only on focus. */}
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:start-2 focus:top-2 focus:z-50 focus:rounded-lg focus:bg-primary focus:px-3 focus:py-2 focus:text-sm focus:font-semibold focus:text-primary-foreground focus:shadow-md"
      >
        {t("a11y.skipToContent")}
      </a>
      <SiteHeader onAuth={openAuth} />

      {/* focus-visible:outline-none — the skip link hands focus here; the
          outline ring on a full-page element renders as a giant frame. */}
      <main id="main" tabIndex={-1} className="flex-1 focus-visible:outline-none">
        <Hero onAuth={openAuth} />
        <FactsBand />
        <TrustStrip />
        <Features />
        <HowItWorks />
        <Solutions />
        <Comparison onAuth={openAuth} />
        <Capabilities />
        <Pricing onAuth={openAuth} />
        <Faq />
        <FinalCta onAuth={openAuth} />
      </main>

      <SiteFooter />
    </div>
  );
}
