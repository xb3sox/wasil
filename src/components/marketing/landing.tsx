"use client";
// Landing root — composes the header, hero, all sections, footer, and the
// auth / legal dialogs. Rendered directly by the default page for signed-out
// visitors.

import * as React from "react";
import { Scale } from "lucide-react";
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

type LegalSection = "privacy" | "terms";

export function Landing() {
  const { t } = useI18n();
  const [authOpen, setAuthOpen] = React.useState(false);
  const [legal, setLegal] = React.useState<LegalSection | null>(null);

  const openAuth = React.useCallback(() => setAuthOpen(true), []);
  const openLegal = React.useCallback((section: LegalSection) => setLegal(section), []);
  const closeLegal = React.useCallback(() => setLegal(null), []);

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

  const legalTitle =
    legal === "privacy" ? t("landing.legalPrivacyTitle") : t("landing.legalTermsTitle");
  const legalBody =
    legal === "privacy" ? t("landing.legalPrivacyBody") : t("landing.legalTermsBody");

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

      <SiteFooter onLegal={openLegal} />

      {/* Sign in / sign up — internal scroll container: the sign-up panel is
          ~650px tall and stock DialogContent has no max-height, so on phones
          in portrait/landscape the demo button + mode toggle were clipped and
          unreachable (same treatment as the legal dialog below). */}
      <Dialog open={authOpen} onOpenChange={setAuthOpen}>
        <DialogContent className="max-w-md">
          <div className="max-h-[75dvh] overflow-y-auto scroll-slim">
            <DialogTitle className="sr-only">{t("landing.authDialogTitle")}</DialogTitle>
            <DialogDescription className="sr-only">{t("landing.authDialogDesc")}</DialogDescription>
            <div className="flex justify-center">
              <AuthPanel />
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Legal drafts (privacy / terms) */}
      <Dialog open={legal !== null} onOpenChange={(open) => !open && closeLegal()}>
        <DialogContent className="max-w-md">
          <div className="max-h-[70dvh] overflow-y-auto scroll-slim pe-1">
            <DialogTitle className="text-lg font-bold">{legalTitle}</DialogTitle>
            <DialogDescription asChild>
              <span className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-warning/15 px-2.5 py-1 text-xs font-bold text-warning">
                <Scale className="size-3.5" aria-hidden />
                {t("landing.legalDraftBadge")}
              </span>
            </DialogDescription>
            <p className="mt-4 text-sm leading-loose text-muted-foreground">{legalBody}</p>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
