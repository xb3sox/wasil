"use client";

/* ── Footer ──────────────────────────────────────────────────────── */

import Link from "next/link";
import { ChevronUp } from "lucide-react";
import { BrandMark } from "@/components/shared/brand-mark";
import { Separator } from "@/components/ui/separator";
import { useI18n } from "@/lib/i18n";
import { scrollToSection } from "./shared";

const FOOTER_ANCHORS = [
  { id: "features", key: "landing.navFeatures" },
  { id: "how", key: "landing.navHow" },
  { id: "solutions", key: "landing.navSolutions" },
  { id: "comparison", key: "landing.navCompare" },
  { id: "pricing", key: "landing.navPricing" },
  { id: "faq", key: "landing.navFaq" },
] as const;

export function SiteFooter() {
  const { t } = useI18n();
  const toTop = () => {
    const reduce =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });
  };
  return (
    <footer className="border-t bg-card/40">
      <div className="mx-auto max-w-7xl px-4 py-12">
        <div className="grid gap-10 md:grid-cols-[1.4fr_1fr_1fr]">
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
                footer carried no contact path at all). */}
            <a
              href="mailto:sales@wasil.ai"
              className="mt-4 inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-primary underline-offset-4 hover:underline sm:min-h-0"
            >
              {t("landing.footerContact")}
              <span dir="ltr" className="text-muted-foreground">
                sales@wasil.ai
              </span>
            </a>
          </div>
          <nav aria-label={t("landing.footerProduct")}>
            <h3 className="text-sm font-bold">{t("landing.footerProduct")}</h3>
            <ul className="mt-4 flex flex-col gap-2.5">
              {FOOTER_ANCHORS.map((a) => (
                <li key={a.id}>
                  <a
                    href={`#${a.id}`}
                    onClick={(e) => {
                      e.preventDefault();
                      scrollToSection(a.id);
                    }}
                    className="inline-flex items-center gap-1 text-sm text-muted-foreground transition-colors hover:text-foreground"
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
                  className="rounded-sm text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
                >
                  {t("landing.footerPrivacy")}
                </Link>
              </li>
              <li>
                <Link
                  href="/legal/terms"
                  className="rounded-sm text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
                >
                  {t("landing.footerTerms")}
                </Link>
              </li>
              <li>
                <Link
                  href="/help"
                  className="rounded-sm text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
                >
                  {t("landing.footerHelp")}
                </Link>
              </li>
            </ul>
          </nav>
        </div>
        {/* shadcn Separator — was a border-t on the row container. */}
        <Separator className="mt-10" />
        <div className="flex flex-col items-center justify-between gap-3 pt-6 text-sm text-muted-foreground sm:flex-row">
          <p>{t("landing.footerRights")}</p>
          <button
            type="button"
            onClick={toTop}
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
