"use client";

/* ── Footer ──────────────────────────────────────────────────────── */

import Link from "next/link";
import { ChevronUp, Mail } from "lucide-react";
import { BrandMark } from "@/components/shared/brand-mark";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { cn } from "@/lib/utils";
import { useI18n } from "@/lib/i18n";
import { currentYear, prefersReducedMotion, scrollToSection, SECTION_WRAP, TILE_SURFACE } from "./shared";
// Single anchor source — imported from site-header (exported there, WAVE-F)
// so the header nav and the footer product column can never drift apart.
// isPlainLeftClick keeps the two navigations behaviorally identical: plain
// clicks smooth-scroll, modified clicks deep-link natively in a new tab.
import { NAV_ITEMS, isPlainLeftClick } from "../site-header";

export function SiteFooter() {
  const { t } = useI18n();
  const year = currentYear();
  const toTop = () => {
    // Shared reduced-motion probe (A1-20) — was an inline matchMedia copy
    // duplicating the export in ./shared.
    window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? "auto" : "smooth" });
  };
  return (
    <footer className="border-t border-border/60 bg-muted/30">
      <div className={cn(SECTION_WRAP, "py-12")}>
        <div className="grid gap-8 md:grid-cols-[1.4fr_1fr_1fr] md:gap-12">
          <div>
            <p className="flex items-center gap-2.5 text-lg font-bold">
              {/* Shared BrandMark — one logo component everywhere (ISSUE-048). */}
              <BrandMark size={30} rounded="rounded-lg" />
              {t("brand")}
            </p>
            <p className="mt-3 max-w-sm text-sm leading-loose text-muted-foreground">
              {t("landing.footerTagline")}
            </p>
            {/* Real contact — the same sales mailbox the pricing enterprise
                line already uses (no invented channel; ISSUE-089 audit: the
                footer carried no contact path at all). Icon link for email
                only — no fabricated WhatsApp number exists to link (WAVE-F:
                the audit suggested wa.me; inventing a number violates the
                honesty rule, so it is skipped). */}
            <a
              href="mailto:sales@wasil.ai"
              className="mt-4 inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-primary underline-offset-4 hover:underline sm:min-h-0"
            >
              <Mail className="size-4" aria-hidden />
              {t("landing.footerContact")}
              <span dir="ltr" className="text-muted-foreground">
                sales@wasil.ai
              </span>
            </a>
          </div>
          <nav aria-label={t("landing.footerProduct")}>
            <h3 className="text-sm font-bold">{t("landing.footerProduct")}</h3>
            <ul className="mt-4 flex flex-col gap-2.5">
              {NAV_ITEMS.map((a) => (
                <li key={a.id}>
                  {/* Real hash anchors (O5) — same plain/modified-click split
                      as the header nav. py-1 (A3-11): the text-sm links are
                      ~20px tall — vertical padding gives touch targets
                      breathing room (applies to every footer column). */}
                  <a
                    href={`#${a.id}`}
                    onClick={(e) => {
                      if (!isPlainLeftClick(e)) return;
                      e.preventDefault();
                      scrollToSection(a.id);
                    }}
                    className="inline-flex items-center gap-1 rounded-sm py-1 text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
                  >
                    {t(a.key)}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
          <nav aria-label={t("landing.footerResources")}>
            <h3 className="text-sm font-bold">{t("landing.footerResources")}</h3>
            <ul className="mt-4 flex flex-col gap-2.5">
              <li>
                <Link
                  href="/legal/privacy"
                  className="rounded-sm py-1 text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
                >
                  {t("landing.footerPrivacy")}
                </Link>
              </li>
              <li>
                <Link
                  href="/legal/terms"
                  className="rounded-sm py-1 text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
                >
                  {t("landing.footerTerms")}
                </Link>
              </li>
              <li>
                <Link
                  href="/help"
                  className="rounded-sm py-1 text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
                >
                  {t("landing.footerHelp")}
                </Link>
              </li>
            </ul>
          </nav>
        </div>
        {/* Mini-CTA row — the last surface on the page closed with legal links
            only; one quiet conversion line gives the scroll a destination.
            TILE_SURFACE keeps the tile grammar (rounded-2xl border bg-card)
            with the primary tint layered on top. ISSUE-108: the line is its
            OWN copy (footerCtaLine) — it used to echo finalTitle verbatim
            (the page's only duplicated headline; R2 audit). */}
        <div
          className={cn(
            TILE_SURFACE,
            "mt-10 flex flex-col items-start justify-between gap-4 border-primary/20 bg-primary/5 px-5 py-4 sm:flex-row sm:items-center",
          )}
        >
          <p className="text-sm font-bold">{t("landing.footerCtaLine")}</p>
          <Button size="sm" className="h-11 rounded-full px-5 font-bold sm:h-9" asChild>
            {/* A1-12: client-side Link — no full-page reload on the page's
                highest-intent click. */}
            <Link href="/login?mode=signup">{t("landing.ctaStart")}</Link>
          </Button>
        </div>
        {/* shadcn Separator — was a border-t on the row container. */}
        <Separator className="mt-10" />
        <div className="flex flex-col items-center justify-between gap-3 pt-6 text-sm text-muted-foreground sm:flex-row">
          {/* suppressHydrationWarning: the year can roll over between SSR and
              hydration on Dec 31 (QA-21). Shared currentYear() helper — the
              dict string no longer hardcodes a year. */}
          <p suppressHydrationWarning>
            © {year} {t("landing.footerRights")}
          </p>
          <button
            type="button"
            onClick={toTop}
            aria-label={t("landing.footerTop")}
            className="inline-flex items-center gap-1.5 rounded-lg text-sm font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
          >
            {t("landing.footerTop")}
            <ChevronUp className="size-4" aria-hidden />
          </button>
        </div>
      </div>
    </footer>
  );
}
