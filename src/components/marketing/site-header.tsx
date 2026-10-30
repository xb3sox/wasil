"use client";
// Sticky glass header — brand, anchor navigation, language toggle, and auth CTAs.

import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n";
import { scrollToSection } from "./sections";

const NAV_ITEMS = [
  { id: "features", key: "landing.navFeatures" },
  { id: "how", key: "landing.navHow" },
  { id: "solutions", key: "landing.navSolutions" },
  { id: "pricing", key: "landing.navPricing" },
  { id: "faq", key: "landing.navFaq" },
] as const;

export function SiteHeader({ onAuth }: { onAuth: () => void }) {
  const { t, lang, setLang } = useI18n();

  const scrollTop = () => window.scrollTo({ top: 0, behavior: "smooth" });

  return (
    <header className="glass sticky top-0 z-50 border-b">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-2 px-4">
        <button
          type="button"
          onClick={scrollTop}
          className="flex shrink-0 items-center gap-2.5 rounded-lg outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
        >
          <span className="flex size-9 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm">
            <Sparkles className="size-5" aria-hidden />
          </span>
          <span className="text-lg font-extrabold tracking-tight">{t("brand")}</span>
        </button>

        <nav aria-label={t("landing.a11yMainNav")} className="hidden items-center gap-1 md:flex">
          {NAV_ITEMS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => scrollToSection(item.id)}
              className="rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent/60 hover:text-foreground"
            >
              {t(item.key)}
            </button>
          ))}
        </nav>

        <div className="flex items-center gap-1.5">
          <Button
            variant="ghost"
            size="sm"
            className="font-bold"
            aria-label={t("landing.a11yLang")}
            onClick={() => setLang(lang === "ar" ? "en" : "ar")}
          >
            {t("landing.langBtn")}
          </Button>
          <Button variant="ghost" size="sm" className="hidden sm:inline-flex" onClick={onAuth}>
            {t("landing.navSignIn")}
          </Button>
          <Button size="sm" className="font-bold" onClick={onAuth}>
            {t("landing.navStart")}
          </Button>
        </div>
      </div>
    </header>
  );
}
