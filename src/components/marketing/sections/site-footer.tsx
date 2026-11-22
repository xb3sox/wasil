"use client";

/* ── Footer ──────────────────────────────────────────────────────── */

import Link from "next/link";
import { ChevronUp, Mail } from "lucide-react";
import { BrandMark } from "@/components/shared/brand-mark";
import { Separator } from "@/components/ui/separator";
import { cn } from "@/lib/utils";
import { useI18n } from "@/lib/i18n";
import { currentYear, prefersReducedMotion, scrollToSection, SECTION_WRAP } from "./shared";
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
            {/* ISSUE-127 P18: tracking-tight + rtl:tracking-normal — the same
                type-scale pairing the header's identical brand lockup
                (text-lg font-bold + BrandMark) carries; without it the EN
                footer brand tracked wider than the header's twin. */}
            <p className="flex items-center gap-2.5 text-lg font-bold tracking-tight rtl:tracking-normal">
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
                honesty rule, so it is skipped).
                ISSUE-127 P18: rounded-sm + the chrome focus recipe — this was
                the only interactive element in the footer with no focus ring
                (and no rounded clip for one); the recipe matches the column
                links, the header pair, and the ISSUE-058 product law. */}
            <a
              href="mailto:sales@wasil.ai"
              className="mt-4 inline-flex min-h-11 items-center gap-1.5 rounded-sm text-sm font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:min-h-0"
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
        {/* The footer CTA strip retired (landing craft pass): FinalCta above
            already owns the page's last ask — two back-to-back conversion
            surfaces read as pressure, not closers. The footer's contact
            mailto (top of the left column) remains the quiet path. */}
        {/* shadcn Separator — was a border-t on the row container.
            ISSUE-127 P18: bg-border/70 — the kit's bare bg-border renders
            full-strength, heavier than both declared hairline tiers; /70
            matches the page's internal-divider weight (comparison rows,
            pricing checklists). */}
        <Separator className="mt-10 bg-border/70" />
        {/* pb-16 (Quick-Wins): the third-party demo-widget FAB floats over
            the bottom-end corner and covers these links on mobile — the
            extra bottom room keeps the last row tappable. */}
        <div className="flex flex-col items-center justify-between gap-3 pt-6 pb-16 text-sm text-muted-foreground sm:flex-row">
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
