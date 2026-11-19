"use client";

/* ── Shared helpers ──────────────────────────────────────────────── */

import * as React from "react";
import { motion, useReducedMotion } from "framer-motion";
import { FileText, Globe, MessageCircleQuestion, Plus, type LucideIcon } from "lucide-react";
import { IconChip } from "@/components/shared/ui-bits";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { useI18n } from "@/lib/i18n";

/**
 * Shared reduced-motion probe (ISSUE-109 A1-20): was triplicated across
 * site-header, site-footer and this file — one export, three consumers.
 */
export function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

export function scrollToSection(id: string): void {
  const el = document.getElementById(id);
  if (!el) return;
  const reduce = prefersReducedMotion();
  el.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
  // Shareable section deep-links (ISSUE-109 A2-10): mirror what the native
  // hash navigation would have put in the URL bar. replaceState (not push)
  // so section hops never pollute the back-button history — the visitor's
  // back still leaves the site, exactly like an unmodified hash click.
  try {
    window.history.replaceState(null, "", `#${id}`);
  } catch {
    /* non-critical cosmetic */
  }
  // Native hash navigation moves focus to the target; our preventDefault'd
  // smooth-scroll didn't — do it explicitly so keyboard/SR users land on the
  // section, not on the trigger they came from. tabIndex={-1} on the section
  // makes it focusable without joining the Tab order (same pattern as #main).
  el.focus({ preventScroll: true });
}

/**
 * Public demo-widget launcher shared by the hero and final CTA secondary
 * buttons (ISSUE-109 A1-08): opens the embedded widget when it has booted,
 * and falls back to the SIGN-UP path (not sign-in) — a visitor clicking
 * "Try the agent" wants to try, so the wrong-form dead end was the highest
 * -friction fallback on the site. Previously copy-pasted in both files.
 */
export function openDemoWidget(onAuth: (intent?: "signup") => void): void {
  const w = window as unknown as { WasilWidget?: { open?: () => void } };
  if (w.WasilWidget?.open) w.WasilWidget.open();
  else onAuth("signup");
}

/**
 * Footer year — one helper for every marketing surface that prints © so the
 * year can never drift between them. Callers still add
 * suppressHydrationWarning (the year can roll over between SSR and hydration
 * on Dec 31 — QA-21).
 */
export function currentYear(): number {
  return new Date().getFullYear();
}

// One source of truth for the landing tile surface (ISSUE-078: was duplicated
// verbatim across 8 call sites). Callers add their own flex-col / padding /
// gradient on top. Deliberately a class string, not the shadcn Card primitive:
// Card's foreign defaults (rounded-xl py-6 shadow-sm gap-6) would need more
// override classes per use than the raw article element — and `article`/
// `figure` carry better semantics for self-contained marketing tiles.
// `card-hover` deliberately NOT included (ISSUE-089): no landing tile is
// clickable, and a hover lift/shadow on static content implies an
// affordance that doesn't exist. Dashboard surfaces (ui-bits) keep the
// utility for genuinely interactive cards.
export const TILE_SURFACE = "h-full rounded-2xl border bg-card";

// One content spine for every landing section (ISSUE-108 D36b): header →
// footer share the same max-w-6xl wrap so left/right content edges align
// page-wide (equal-edges law; the old 7xl/6xl mix left the hero and footer
// wider than every mid section). Backgrounds stay full-bleed — only the
// content column is constrained.
export const SECTION_WRAP = "mx-auto w-full max-w-6xl px-4 sm:px-6";

export function Reveal({
  children,
  delay = 0,
  className,
}: {
  children: React.ReactNode;
  delay?: number;
  className?: string;
}) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      // data-reveal lets print/PDF stylesheets force the final state
      // (ISSUE-109 A2-03): below-fold sections otherwise start at opacity:0
      // and print/save-as-PDF captures blank bands.
      data-reveal
      className={className}
      initial={reduce ? undefined : { opacity: 0, y: 20 }}
      whileInView={reduce ? undefined : { opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.2 }}
      transition={{ duration: 0.55, delay, ease: [0.22, 1, 0.36, 1] }}
    >
      {children}
    </motion.div>
  );
}

export function SectionHead({
  eyebrow,
  title,
  sub,
  align = "center",
  variant = "pill",
}: {
  eyebrow: string;
  title: string;
  sub?: string;
  /** "start" = editorial layouts (showcase, proof band) — head reads from the
      inline-start edge; "center" is the classic stacked-section head. */
  align?: "center" | "start";
  /** "editorial" swaps the Badge pill for a typographic eyebrow — a second
      head grammar so the page's sections stop sharing one look (the pill
      variant stays the default for classic stacked sections). */
  variant?: "pill" | "editorial";
}) {
  const { lang } = useI18n();
  return (
    <Reveal
      className={cn(
        "max-w-2xl",
        align === "center"
          ? "mx-auto text-center"
          : "text-start",
      )}
    >
      {variant === "editorial" ? (
        <p className="text-xs font-bold uppercase tracking-widest text-primary rtl:tracking-normal">
          {eyebrow}
        </p>
      ) : (
        /* shadcn Badge with the `soft` variant — was a hand-rolled chip span. */
        <Badge variant="soft" className="rounded-full px-3 py-1 font-bold">
          {eyebrow}
        </Badge>
      )}
      <h2
        className={cn(
          "mt-3 text-3xl font-bold text-balance md:text-4xl",
          lang === "ar" && "rtl:tracking-normal tracking-tight",
        )}
      >
        {title}
      </h2>
      {sub ? (
        <p className={cn("mt-4 text-muted-foreground", lang === "ar" ? "leading-loose" : "leading-relaxed")}>
          {sub}
        </p>
      ) : null}
    </Reveal>
  );
}

/**
 * Big-type capability fact tile (proof band). Values stay TEXTUAL — the
 * honesty law forbids count-up/animated numerics, and every stat must map to
 * a verified product capability (see facts-band rationale, ISSUE-081).
 */
export function StatTile({
  icon: Icon,
  value,
  label,
  className,
}: {
  /** Optional lucide icon — the ISSUE-108 proof strip adds a visual anchor
   * above the value (icons scan faster than bare text; R1 research). */
  icon?: LucideIcon;
  value: string;
  label: string;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col justify-center gap-2 rounded-2xl border bg-card px-6 py-7",
        className,
      )}
    >
      {Icon ? (
        <span className="flex size-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
          <Icon className="size-4.5" aria-hidden />
        </span>
      ) : null}
      {/* AR numerals stay Latin (U+200E pattern lives in the dicts); text-2xl
          keeps 390px single-column wraps to one line for the four facts. */}
      <p className="text-2xl font-bold tracking-tight tabular-nums md:text-3xl rtl:tracking-normal">
        {value}
      </p>
      <p className="text-xs text-muted-foreground md:text-sm">{label}</p>
    </div>
  );
}

/**
 * Numbered step marker for the how-it-works rail — big ghost numeral + solid
 * chip, direction-safe (numerals are direction-neutral; the rail itself draws
 * its connector with logical borders in the section component).
 */
export function GlyphStep({
  index,
  total,
  className,
}: {
  index: number;
  total: number;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-2",
        className,
      )}
    >
      <span className="flex size-8 items-center justify-center rounded-full bg-primary/10 text-sm font-bold text-primary ring-1 ring-primary/25">
        {index}
      </span>
      <span aria-hidden className="text-2xs font-medium text-muted-foreground">
        / {total}
      </span>
    </span>
  );
}

export function IconTile({ icon: Icon, className }: { icon: LucideIcon; className?: string }) {
  // Delegates to the shared IconChip (ISSUE-059) — one chip grammar everywhere.
  return <IconChip icon={Icon} size="lg" className={cn("rounded-xl", className)} />;
}

/** Segmented عربي/EN pill — the bilingual-toggle mock. Static by law (the
 *  hero chat owns the page's motion); shared by the features bento and the
 *  how-it-works playground mock so the control looks identical in both. */
export function LangPill() {
  const { t } = useI18n();
  return (
    <div
      role="img"
      aria-label={t("landing.bentoLangAria")}
      className="flex w-fit rounded-full border bg-background p-1"
    >
      <span className="rounded-full bg-primary px-3 py-1 text-xs font-bold text-primary-foreground">
        {t("landing.bentoSegAr")}
      </span>
      <span className="px-3 py-1 text-xs font-bold text-muted-foreground">
        {t("landing.bentoSegEn")}
      </span>
    </div>
  );
}

/** Knowledge-source chips mock — the REAL source types the product ships
 *  (links, Q&A pairs, pasted text — deliberately NO file-upload icon: the
 *  feature does not exist yet, honesty law). The dashed add-chip closes the
 *  row like the builder's own source picker. Shared by the features bento
 *  and the how-it-works teach step. */
export function SourceChips() {
  const { t } = useI18n();
  const chips: { icon: LucideIcon; key: string }[] = [
    { icon: Globe, key: "landing.bentoSrcWeb" },
    { icon: MessageCircleQuestion, key: "landing.bentoSrcQa" },
    { icon: FileText, key: "landing.bentoSrcText" },
  ];
  return (
    <div className="flex flex-wrap gap-2">
      {chips.map((c) => (
        <span
          key={c.key}
          className="flex items-center gap-1.5 rounded-full border bg-background px-2.5 py-1.5 text-2xs font-semibold"
        >
          <c.icon className="size-3.5 shrink-0 text-primary" aria-hidden />
          {t(c.key)}
        </span>
      ))}
      <span className="flex items-center gap-1.5 rounded-full border border-dashed px-2.5 py-1.5 text-2xs font-medium text-muted-foreground">
        <Plus className="size-3.5 shrink-0" aria-hidden />
        {t("landing.bentoSrcAdd")}
      </span>
    </div>
  );
}
