"use client";

/* ── Shared helpers ──────────────────────────────────────────────── */

import * as React from "react";
import { motion, useReducedMotion } from "framer-motion";
import { IconChip } from "@/components/shared/ui-bits";
import type { LucideIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { useI18n } from "@/lib/i18n";

export function scrollToSection(id: string): void {
  const el = document.getElementById(id);
  if (!el) return;
  const reduce =
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  el.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
  // Native hash navigation moves focus to the target; our preventDefault'd
  // smooth-scroll didn't — do it explicitly so keyboard/SR users land on the
  // section, not on the trigger they came from. tabIndex={-1} on the section
  // makes it focusable without joining the Tab order (same pattern as #main).
  el.focus({ preventScroll: true });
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
}: {
  eyebrow: string;
  title: string;
  sub?: string;
  /** "start" = editorial layouts (showcase, proof band) — head reads from the
      inline-start edge; "center" is the classic stacked-section head. */
  align?: "center" | "start";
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
      {/* shadcn Badge with the `soft` variant — was a hand-rolled chip span. */}
      <Badge variant="soft" className="rounded-full px-3 py-1 font-bold">
        {eyebrow}
      </Badge>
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
  value,
  label,
  className,
}: {
  value: string;
  label: string;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col justify-center gap-1 rounded-2xl border bg-card px-6 py-7",
        className,
      )}
    >
      {/* AR numerals stay Latin (U+200E pattern lives in the dicts); text-3xl
          keeps 390px single-column wraps to one line for the four facts. */}
      <p className="text-3xl font-bold tracking-tight md:text-4xl rtl:tracking-normal">
        {value}
      </p>
      <p className="text-sm text-muted-foreground">{label}</p>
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
      <span aria-hidden className="text-2xs font-medium text-muted-foreground/70">
        / {total}
      </span>
    </span>
  );
}

export function IconTile({ icon: Icon, className }: { icon: LucideIcon; className?: string }) {
  // Delegates to the shared IconChip (ISSUE-059) — one chip grammar everywhere.
  return <IconChip icon={Icon} size="lg" className={cn("rounded-xl", className)} />;
}
