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

export function SectionHead({ eyebrow, title, sub }: { eyebrow: string; title: string; sub?: string }) {
  const { lang } = useI18n();
  return (
    <Reveal className="mx-auto max-w-2xl text-center">
      {/* shadcn Badge with the `soft` variant — was a hand-rolled chip span. */}
      <Badge variant="soft" className="rounded-full px-3 py-1 font-bold">
        {eyebrow}
      </Badge>
      <h2 className="mt-3 text-3xl font-bold text-balance md:text-4xl">{title}</h2>
      {sub ? (
        <p className={cn("mt-4 text-muted-foreground", lang === "ar" ? "leading-loose" : "leading-relaxed")}>
          {sub}
        </p>
      ) : null}
    </Reveal>
  );
}

export function IconTile({ icon: Icon, className }: { icon: LucideIcon; className?: string }) {
  // Delegates to the shared IconChip (ISSUE-059) — one chip grammar everywhere.
  return <IconChip icon={Icon} size="lg" className={cn("rounded-xl", className)} />;
}
