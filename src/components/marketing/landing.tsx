"use client";
// Landing root — composes the header, hero, all sections, footer, and the
// auth dialog. Rendered directly by the default page for signed-out visitors.
// Legal pages moved to standalone routes: /legal/privacy, /legal/terms.

import * as React from "react";
import { AuthPanel } from "@/components/app/auth-panel";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Hero } from "./hero";
import { SiteHeader } from "./site-header";
import {
  Faq,
  FactsBand,
  Features,
  FinalCta,
  HowItWorks,
  Pricing,
  SiteFooter,
  Solutions,
  TrustStrip,
} from "./sections";
import { useI18n } from "@/lib/i18n";

export function Landing() {
  const { t } = useI18n();
  const [authOpen, setAuthOpen] = React.useState(false);

  const openAuth = React.useCallback(() => setAuthOpen(true), []);

  // Team invite deep-links (/?invite=TOKEN) used to land on the generic
  // marketing page with the token silently unread — the invitee had no idea
  // what the link was for. Auto-open the auth panel so the invite flow starts
  // immediately. Same for password-reset links (/?reset=TOKEN) from the
  // transactional email.
  React.useEffect(() => {
    try {
      const sp = new URLSearchParams(window.location.search);
      if (sp.get("invite") || sp.get("reset") || sp.get("verified")) setAuthOpen(true);
    } catch {
      /* no window (SSR guard) — ignore */
    }
  }, []);

  return (
    <div className="flex min-h-dvh flex-col bg-background">
      {/* Skip link — first focusable element, visible only on focus. */}
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:start-2 focus:top-2 focus:z-50 focus:rounded-lg focus:bg-primary focus:px-3 focus:py-2 focus:text-sm focus:font-semibold focus:text-primary-foreground focus:shadow-md"
      >
        {t("a11y.skipToContent")}
      </a>
      <SiteHeader onAuth={openAuth} />

      <main id="main" className="flex-1">
        <Hero onAuth={openAuth} />
        <FactsBand />
        <TrustStrip />
        <Features />
        <HowItWorks />
        <Solutions />
        <Pricing onAuth={openAuth} />
        <Faq />
        <FinalCta onAuth={openAuth} />
      </main>

      <SiteFooter />

      {/* Sign in / sign up — internal scroll container: the sign-up panel is
          tall (form + demo grid) and stock DialogContent has no max-height, so
          on phones the demo button + mode toggle were clipped and unreachable.
          Side margins keep the card floating on narrow viewports;
          overscroll-contain stops the panel scroll from chaining to the page. */}
      <Dialog open={authOpen} onOpenChange={setAuthOpen}>
        <DialogContent className="max-w-[calc(100%-1.5rem)] p-4 sm:p-6">
          <div className="max-h-[85dvh] overflow-y-auto overscroll-contain scroll-slim">
            <DialogTitle className="sr-only">{t("landing.authDialogTitle")}</DialogTitle>
            <DialogDescription className="sr-only">{t("landing.authDialogDesc")}</DialogDescription>
            <div className="flex justify-center">
              <AuthPanel />
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
