"use client";
// Sticky header — brand, anchor navigation, language + theme toggles, and
// auth CTAs. Mobile users get the same anchors via a hamburger + Sheet
// (direction-aware side).
//
// Scroll chrome (WAVE-F): one rAF-throttled listener drives the scrolled
// hairline, hide-on-scroll-down / reveal-on-scroll-up, and the
// reading-progress hairline. The bar is solid bg-background (flat law); the
// scrolled state is one clean mechanism — the bottom hairline fades in.
// The progress hairline is written ref-first via style.setProperty (zero
// re-renders per frame); scroll-spy moved to an IntersectionObserver (no
// per-frame getBoundingClientRect loops).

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
import { prefersReducedMotion, scrollToSection } from "./sections/shared";

// Single source of truth for the landing anchors — the footer maps its
// product column from this export too (WAVE-F: the two lists used to drift).
// ISSUE-127: the verticals (Solutions) section retired from the homepage —
// its anchor left the nav with it.
export const NAV_ITEMS = [
  { id: "features", key: "landing.navFeatures" },
  { id: "how", key: "landing.navHow" },
  { id: "comparison", key: "landing.navCompare" },
  { id: "pricing", key: "landing.navPricing" },
  { id: "faq", key: "landing.navFaq" },
] as const;

/**
 * True for an unmodified primary activation (left-click, touch, keyboard
 * Enter). Modified clicks — cmd/ctrl/shift/alt or non-primary buttons (which
 * fire auxclick, not click) — return false so the browser keeps its default:
 * `href="#id"` deep-links natively (new tab, middle-click, no-JS fallback).
 * Shared by the desktop nav, the mobile Sheet, and the footer product column
 * so all three behave identically.
 */
export function isPlainLeftClick(e: React.MouseEvent<HTMLAnchorElement>): boolean {
  return e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;
}

export function SiteHeader({ onAuth }: { onAuth: (intent?: "signup") => void }) {
  const { t, lang, setLang } = useI18n();
  const { resolvedTheme, setTheme } = useTheme();
  const [navOpen, setNavOpen] = React.useState(false);
  // resolvedTheme is undefined until next-themes hydrates — keep server and
  // first client render identical (disabled placeholder) behind `mounted`.
  const [mounted, setMounted] = React.useState(false);
  React.useEffect(() => setMounted(true), []);

  // Scroll-reactive chrome. Initial state is all-neutral so SSR and first
  // render match.
  const [scrolled, setScrolled] = React.useState(false);
  const [hidden, setHidden] = React.useState(false);
  const [activeId, setActiveId] = React.useState<string | null>(null);
  const hairlineRef = React.useRef<HTMLDivElement | null>(null);
  const lastY = React.useRef(0);
  // Programmatic scrolls (nav taps, back-to-top) must not hide the header —
  // it would swallow the freshly highlighted section indicator mid-glide.
  const suppressHideUntil = React.useRef(0);

  React.useEffect(() => {
    let raf = 0;
    const measure = () => {
      raf = 0;
      const y = window.scrollY;
      setScrolled(y > 8);
      // Hide on scroll-down, reveal on scroll-up — gated past the first 80px
      // so the top of the page always shows full chrome. -translate-y-full is
      // physical and therefore correct in both RTL and LTR.
      const dy = y - lastY.current;
      lastY.current = y;
      if (Date.now() < suppressHideUntil.current || y <= 80 || dy < -4) {
        setHidden(false);
      } else if (dy > 4) {
        setHidden(true);
      }
      // Reading-progress hairline — ref-driven (no per-frame setState).
      const max = document.documentElement.scrollHeight - window.innerHeight;
      hairlineRef.current?.style.setProperty(
        "transform",
        `scaleX(${max > 0 ? Math.min(1, y / max) : 0})`,
      );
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

  // Scroll-spy: an IntersectionObserver watches each section against a thin
  // band around 30–40% of the viewport height (the old reading line at 35%).
  // The last section in DOM order that intersects the band is active; above
  // the first section nothing is. aria-current stays the consumer contract.
  React.useEffect(() => {
    const crossing = new Set<string>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) crossing.add(e.target.id);
          else crossing.delete(e.target.id);
        }
        let current: string | null = null;
        for (const item of NAV_ITEMS) {
          if (crossing.has(item.id)) current = item.id;
        }
        setActiveId(current);
      },
      { rootMargin: "-30% 0px -60% 0px" },
    );
    for (const item of NAV_ITEMS) {
      const el = document.getElementById(item.id);
      if (el) observer.observe(el);
    }
    return () => observer.disconnect();
  }, []);

  const toggleTheme = () => setTheme(resolvedTheme === "dark" ? "light" : "dark");

  // CSS-swapped icons: both render, the class decides which shows — click uses
  // resolvedTheme so the "system" choice flips to its opposite too. No size-*
  // on the icons (ISSUE-075): Button auto-sizes svg children to size-4.
  const themeIcons = (
    <>
      <Sun className="dark:hidden" />
      <Moon className="hidden dark:block" />
    </>
  );
  // Same footprint placeholder shown pre-hydration (no icon flash/mismatch).
  const themePlaceholder = <span className="size-4" aria-hidden />;

  const scrollTop = () => {
    // Covers the longest smooth glide (header→faq) so the header never
    // mid-flight-hides during a programmatic jump.
    suppressHideUntil.current = Date.now() + 1500;
    window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? "auto" : "smooth" });
  };

  const goSection = (id: string) => {
    suppressHideUntil.current = Date.now() + 1500;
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
        "sticky top-0 z-50 border-b border-transparent bg-background transition-[transform,border-color] duration-300",
        scrolled && "border-border/60",
        hidden ? "-translate-y-full" : "translate-y-0",
      )}
    >
      {/* Header compresses one step once scrolled (h-16 → h-14, WAVE-F). */}
      <div
        className={cn(
          "mx-auto flex w-full max-w-6xl items-center justify-between gap-2 px-4 transition-[height] duration-300 sm:px-6",
          scrolled ? "h-14" : "h-16",
        )}
      >
        <button
          type="button"
          onClick={scrollTop}
          className="flex shrink-0 items-center gap-2.5 rounded-lg outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
        >
          {/* Real platform logo — was a hand-rolled Sparkles chip (ISSUE-048). */}
          <BrandMark size={36} />
          <span className="text-lg font-bold tracking-tight rtl:tracking-normal">{t("brand")}</span>
        </button>

        <nav aria-label={t("landing.a11yMainNav")} className="hidden items-center gap-1 lg:flex">
          {NAV_ITEMS.map((item) => {
            const active = activeId === item.id;
            return (
              // Real anchors (docs/archive/UX-RESEARCH.md §6.5 / O5): href="#id" makes every
              // section deep-linkable — middle-click, cmd-click and the no-JS
              // fallback all use native hash navigation. Plain left-clicks are
              // still intercepted for the smooth scroll + focus handoff
              // (scrollToSection) and the suppress-hide guard; scroll-spy
              // keeps driving aria-current exactly as before.
              <a
                key={item.id}
                href={`#${item.id}`}
                onClick={(e) => {
                  if (!isPlainLeftClick(e)) return;
                  e.preventDefault();
                  goSection(item.id);
                }}
                aria-current={active ? "location" : undefined}
                className={cn(
                  "relative whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium transition-colors hover:bg-accent/50 hover:text-foreground focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
                  active ? "text-foreground" : "text-muted-foreground",
                )}
              >
                {t(item.key)}
                {/* Reading-position indicator — a quiet 3px underline under
                    the section the visitor is currently viewing (Quick-Wins:
                    2px read as a hairline flicker, 3px holds at 1×/2× DPR). */}
                <span
                  aria-hidden
                  className={cn(
                    "absolute inset-x-2.5 bottom-0.5 h-[3px] rounded-full bg-primary transition-opacity duration-200",
                    active ? "opacity-100" : "opacity-0",
                  )}
                />
              </a>
            );
          })}
        </nav>

        {/* Actions cluster — lg:gap-3 (Quick-Wins): the 1.5 gap crowded the
            sign-in/CTA pair against the toggles once the nav is visible.
            gap-1 under sm: at 390px the 4-control cluster (theme/lang/CTA/
            hamburger) overflowed the row by 11px and clipped the hamburger. */}
        <div className="flex items-center gap-1 sm:gap-1.5 lg:gap-3">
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
          {/* A1-09/A2-05: the bare sm ghost measured 28px tall — 44px touch
              target on mobile, sm:h-9 (36px) matching the theme toggle's
              desktop scale. */}
          <Button
            variant="ghost"
            size="sm"
            className="h-11 px-3 font-bold sm:h-9"
            aria-label={`${t("landing.langBtn")} — ${t("landing.a11yLang")}`}
            onClick={() => setLang(lang === "ar" ? "en" : "ar")}
          >
            {t("landing.langBtn")}
          </Button>
          <Button variant="ghost" size="sm" className="hidden sm:inline-flex" onClick={() => onAuth()}>
            {t("landing.navSignIn")}
          </Button>
          {/* Pill geometry — every primary CTA on the page is rounded-full
              (hero/comparison/pricing/final); the header button was the last
              rounded-md conversion surface (ISSUE-089 audit). h-11 keeps the
              44px touch target on mobile; desktop relaxes to h-9 px-4 so the
              CTA doesn't outweigh its compact ghost siblings (WAVE-F). */}
          <Button
            className="h-11 rounded-full px-3 font-bold sm:h-9 sm:px-4"
            onClick={() => onAuth("signup")}
          >
            {t("landing.navStart")}
          </Button>

          {/* Mobile navigation — same anchors, direction-aware sheet side */}
          <Sheet open={navOpen} onOpenChange={setNavOpen}>
            <SheetTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                // R3 (FE-2): the hamburger missed the touch-target sweep —
                // 44px on mobile, desktop scale preserved, hidden ≥lg (in
                // lockstep with the desktop nav — A1-01: at md the row
                // clipped the "Start free" CTA at 768px).
                className="size-11 sm:size-9 lg:hidden"
                aria-label={t("landing.a11yMainNav")}
              >
                <Menu aria-hidden />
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
                        // Same helper as the desktop nav: plain taps get the
                        // sheet-close + deferred smooth scroll; modified
                        // clicks fall through to native hash navigation.
                        if (!isPlainLeftClick(e)) return;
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
          border. aria-hidden: purely decorative. Width is written ref-first
          from the scroll handler (no per-frame re-render). */}
      <div aria-hidden className="absolute inset-x-0 bottom-0 h-0.5 overflow-hidden">
        <div
          ref={hairlineRef}
          className="h-full w-full origin-left bg-primary transition-transform duration-150 ease-out rtl:origin-right"
          style={{ transform: "scaleX(0)" }}
        />
      </div>
    </header>
  );
}
