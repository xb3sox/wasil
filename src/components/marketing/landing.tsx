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

  const legalTitle =
    legal === "privacy" ? t("landing.legalPrivacyTitle") : t("landing.legalTermsTitle");
  const legalBody =
    legal === "privacy" ? t("landing.legalPrivacyBody") : t("landing.legalTermsBody");

  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <SiteHeader onAuth={openAuth} />

      <main className="flex-1">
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

      {/* Sign in / sign up */}
      <Dialog open={authOpen} onOpenChange={setAuthOpen}>
        <DialogContent className="max-w-md">
          <DialogTitle className="sr-only">{t("landing.authDialogTitle")}</DialogTitle>
          <DialogDescription className="sr-only">{t("landing.authDialogDesc")}</DialogDescription>
          <div className="flex justify-center">
            <AuthPanel />
          </div>
        </DialogContent>
      </Dialog>

      {/* Legal drafts (privacy / terms) */}
      <Dialog open={legal !== null} onOpenChange={(open) => !open && closeLegal()}>
        <DialogContent className="max-w-md">
          <div className="max-h-[70dvh] overflow-y-auto scroll-slim pe-1">
            <DialogTitle className="text-lg font-bold">{legalTitle}</DialogTitle>
            <DialogDescription asChild>
              <span className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-warning/15 px-2.5 py-1 text-xs font-bold text-warning-foreground">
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
