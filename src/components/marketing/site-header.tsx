"use client";
// Sticky glass header — brand, anchor navigation, language + theme toggles, and
// auth CTAs. Mobile users get the same anchors via a hamburger + Sheet
// (direction-aware side).

import * as React from "react";
import { Menu, Moon, Sun } from "lucide-react";
import { BrandMark } from "@/components/shared/brand-mark";
import { useTheme } from "next-themes";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { useI18n } from "@/lib/i18n";
import { scrollToSection } from "./sections/shared";

const NAV_ITEMS = [
  { id: "features", key: "landing.navFeatures" },
  { id: "how", key: "landing.navHow" },
  { id: "solutions", key: "landing.navSolutions" },
  { id: "comparison", key: "landing.navCompare" },
  { id: "pricing", key: "landing.navPricing" },
  { id: "faq", key: "landing.navFaq" },
] as const;

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

export function SiteHeader({ onAuth }: { onAuth: (intent?: "signup") => void }) {
  const { t, lang, setLang } = useI18n();
  const { resolvedTheme, setTheme } = useTheme();
  const [navOpen, setNavOpen] = React.useState(false);
  // resolvedTheme is undefined until next-themes hydrates — keep server and
  // first client render identical (disabled placeholder) behind `mounted`.
  const [mounted, setMounted] = React.useState(false);
  React.useEffect(() => setMounted(true), []);

  // Scroll-reactive chrome: one passive rAF-throttled listener drives the
  // glass intensification, the reading-progress hairline, and the scroll-spy
  // highlight. Initial state is all-neutral so SSR and first render match.
  const [scrolled, setScrolled] = React.useState(false);
  const [progress, setProgress] = React.useState(0);
  const [activeId, setActiveId] = React.useState<string | null>(null);

  React.useEffect(() => {
    let raf = 0;
    const measure = () => {
      raf = 0;
      const y = window.scrollY;
      setScrolled(y > 8);
      const max = document.documentElement.scrollHeight - window.innerHeight;
      setProgress(max > 0 ? Math.min(1, y / max) : 0);
      // Scroll-spy: the last section whose top crossed the reading line at
      // 35% viewport height wins. Above the first section → nothing active.
      const line = y + window.innerHeight * 0.35;
      let current: string | null = null;
      for (const item of NAV_ITEMS) {
        const el = document.getElementById(item.id);
        if (el && el.getBoundingClientRect().top + y <= line) current = item.id;
      }
      setActiveId(current);
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(measure);
    };
    measure();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      if (raf) cancelAnimationFrame(raf);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);

  const toggleTheme = () => setTheme(resolvedTheme === "dark" ? "light" : "dark");

  // CSS-swapped icons: both render, the class decides which shows — click uses
  // resolvedTheme so the "system" choice flips to its opposite too.
  const themeIcons = (
    <>
      <Sun className="size-4.5 dark:hidden" />
      <Moon className="hidden size-4.5 dark:block" />
    </>
  );
  // Same footprint placeholder shown pre-hydration (no icon flash/mismatch).
  const themePlaceholder = <span className="size-4.5" aria-hidden />;

  const scrollTop = () =>
    window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? "auto" : "smooth" });

  const goSection = (id: string) => {
    setNavOpen(false);
    // Defer until after the mobile Sheet unlocks scrolling — scrolling while
    // the Radix scroll-lock is still engaged swallows the first nav tap.
    if (navOpen) {
      window.setTimeout(() => scrollToSection(id), 350);
    } else {
      scrollToSection(id);
    }
  };

  return (
    <header
      className={cn(
        "glass sticky top-0 z-50 border-b transition-shadow duration-300",
        scrolled && "shadow-lg shadow-foreground/5",
      )}
    >
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-2 px-4">
        <button
          type="button"
          onClick={scrollTop}
          className="flex shrink-0 items-center gap-2.5 rounded-lg outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
        >
          {/* Real platform logo — was a hand-rolled Sparkles chip (ISSUE-048). */}
          <BrandMark size={36} className="shadow-sm" />
          <span className="text-lg font-bold tracking-tight rtl:tracking-normal">{t("brand")}</span>
        </button>

        <nav aria-label={t("landing.a11yMainNav")} className="hidden items-center gap-1 md:flex">
          {NAV_ITEMS.map((item) => {
            const active = activeId === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => scrollToSection(item.id)}
                aria-current={active ? "location" : undefined}
                className={cn(
                  "relative rounded-lg px-3 py-2 text-sm font-medium transition-colors hover:bg-accent/50 hover:text-foreground focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
                  active ? "text-foreground" : "text-muted-foreground",
                )}
              >
                {t(item.key)}
                {/* Reading-position indicator — a quiet 2px underline under the
                    section the visitor is currently viewing. */}
                <span
                  aria-hidden
                  className={cn(
                    "absolute inset-x-2.5 bottom-0.5 h-0.5 rounded-full bg-primary transition-opacity duration-200",
                    active ? "opacity-100" : "opacity-0",
                  )}
                />
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-1.5">
          <Button
            variant="ghost"
            size="icon"
            className="size-11 sm:size-9"
            disabled={!mounted}
            onClick={toggleTheme}
            aria-label={t("a11y.toggleTheme")}
            title={t("a11y.toggleTheme")}
          >
            {mounted ? themeIcons : themePlaceholder}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="font-bold"
            aria-label={t("landing.a11yLang")}
            onClick={() => setLang(lang === "ar" ? "en" : "ar")}
          >
            {t("landing.langBtn")}
          </Button>
          <Button variant="ghost" size="sm" className="hidden sm:inline-flex" onClick={() => onAuth()}>
            {t("landing.navSignIn")}
          </Button>
          {/* Pill geometry — every primary CTA on the page is rounded-full
              (hero/comparison/pricing/final); the header button was the last
              rounded-md conversion surface (ISSUE-089 audit). */}
          <Button size="sm" className="rounded-full font-bold" onClick={() => onAuth("signup")}>
            {t("landing.navStart")}
          </Button>

          {/* Mobile navigation — same anchors, direction-aware sheet side */}
          <Sheet open={navOpen} onOpenChange={setNavOpen}>
            <SheetTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                // R3 (FE-2): the hamburger missed the touch-target sweep —
                // 44px on mobile, desktop scale preserved, hidden ≥md.
                className="size-11 sm:size-9 md:hidden"
                aria-label={t("landing.a11yMainNav")}
              >
                <Menu className="size-5" aria-hidden />
              </Button>
            </SheetTrigger>
            <SheetContent side={lang === "ar" ? "right" : "left"} className="w-80">
              <SheetHeader>
                <SheetTitle className="flex items-center gap-2 text-lg font-bold">
                  <BrandMark size={28} rounded="rounded-lg" />
                  {t("brand")}
                </SheetTitle>
              </SheetHeader>
              <nav aria-label={t("landing.a11yMainNav")} className="flex flex-col gap-1 px-4">
                {NAV_ITEMS.map((item) => {
                  const active = activeId === item.id;
                  return (
                    <a
                      key={item.id}
                      href={`#${item.id}`}
                      aria-current={active ? "location" : undefined}
                      onClick={(e) => {
                        e.preventDefault();
                        goSection(item.id);
                      }}
                      className={cn(
                        "rounded-lg px-3 py-2.5 text-sm font-medium transition-colors hover:bg-accent/50 hover:text-foreground focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
                        active ? "bg-accent/50 text-foreground" : "text-muted-foreground",
                      )}
                    >
                      {t(item.key)}
                    </a>
                  );
                })}
              </nav>
              <div className="px-4 pb-2">
                <Button
                  variant="outline"
                  className="h-11 w-full justify-between"
                  disabled={!mounted}
                  onClick={toggleTheme}
                  aria-label={t("a11y.toggleTheme")}
                >
                  <span className="text-sm font-medium">{t("a11y.toggleTheme")}</span>
                  {mounted ? themeIcons : themePlaceholder}
                </Button>
              </div>
              {/* Sign-in path — the mobile Sheet previously offered only
                  Start free + theme; sign-in existed on desktop only
                  (ISSUE-089 audit). */}
              <div className="px-4 pb-3">
                <Button
                  variant="outline"
                  className="h-11 w-full rounded-full font-bold"
                  onClick={() => {
                    setNavOpen(false);
                    onAuth();
                  }}
                >
                  {t("landing.navSignIn")}
                </Button>
              </div>
              <div className="px-4 pb-4">
                <Button
                  className="h-11 w-full rounded-full font-bold"
                  onClick={() => {
                    setNavOpen(false);
                    onAuth("signup");
                  }}
                >
                  {t("landing.navStart")}
                </Button>
              </div>
            </SheetContent>
          </Sheet>
        </div>
      </div>

      {/* Reading-progress hairline — grows from the inline reading start in
          both directions (origin follows dir), riding the header's bottom
          border. aria-hidden: purely decorative. */}
      <div aria-hidden className="absolute inset-x-0 bottom-0 h-0.5 overflow-hidden">
        <div
          className="h-full w-full origin-left bg-gradient-to-r from-primary via-primary to-accent transition-transform duration-150 ease-out rtl:origin-right"
          style={{ transform: `scaleX(${progress})` }}
        />
      </div>
    </header>
  );
}
