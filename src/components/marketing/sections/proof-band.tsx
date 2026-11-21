"use client";

/* ── Proof strip (capability stats directly under the hero) ──────── */

// ISSUE-108 D36c: the merged band splits — this surface keeps ONLY the four
// verified capability facts (now with icons as the visual anchor), tight
// under the hero as the early proof band (R1: proof placed early). The
// disclosed persona quotes moved to the mid-page Testimonials section; the
// pausable marquee retired with them (nothing moves → the WCAG 2.2.2
// pause machinery is no longer needed, and the motion budget calms down).
//
// Honesty law (docs/CONSTITUTION.md A11): stat values stay TEXTUAL
// capability facts — no count-up, no fabricated traction numerals.

import { Clock, Languages, MousePointerClick, Timer } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { Reveal, SECTION_WRAP, StatTile } from "./shared";

// The four verified platform capabilities, dict-pinned in both locales.
// REV-D: ONE unboxed divider rail — hairline-stacked rows on phones,
// border-separated columns from lg — replacing the four-box card wall
// between the hero and the features (an editorial strip, not tiles). Full
// mobile rows also retire the documented ISSUE-081 ~170px-card overflow on
// the bilingual fact. No heading: the facts are self-describing and the
// section stays a quiet strip. REV-B #5: each fact keeps its distinct
// --chart-N token (tintVar) so the row still scans as four proofs.
const FACTS = [
  { icon: Timer, valueKey: "landing.fact1Value", labelKey: "landing.fact1Label", tintVar: "--chart-2" },
  { icon: Clock, valueKey: "landing.fact2Value", labelKey: "landing.fact2Label", tintVar: "--chart-3" },
  { icon: Languages, valueKey: "landing.fact3Value", labelKey: "landing.fact3Label", tintVar: "--chart-4" },
  { icon: MousePointerClick, valueKey: "landing.fact4Value", labelKey: "landing.fact4Label", tintVar: "--chart-5" },
] as const;

export function ProofBand() {
  const { t } = useI18n();
  return (
    /* Contrast band rhythm (docs/archive/DESIGN-DECISIONS.md §1.1): one
       bg-muted/40 band
       between the paper hero and the features section, bordered with
       hairlines; the hero's own fade line hands off at the top edge. A
       strip, not a full section — py-10/12 keeps it one glance tall. */
    <section className="border-y border-border/60 bg-muted/40 py-10 md:py-12">
      <div className={SECTION_WRAP}>
        <Reveal>
          {/* Divider stat rail (REV-D): one unboxed line — mobile stacks the
              cells with hairlines between rows (divide-y), lg runs them as
              border-separated columns (first cell flush at the inline start,
              last flush at the end). Logical border-s throughout, so the
              dividers flip with the reading direction. ISSUE-127: each cell
              leads with a mono index readout (01–04) — the proof strip joins
              the instrument language instead of reading as generic template
              furniture (VLM round 1). */}
          <div className="flex flex-col divide-y divide-border/60 lg:flex-row lg:divide-y-0">
            {FACTS.map((fact, i) => (
              <div
                key={fact.valueKey}
                className="py-4 lg:flex-1 lg:border-s lg:border-border/60 lg:px-8 lg:py-2 lg:first:border-s-0 lg:first:ps-0 lg:last:pe-0"
              >
                <div className="flex items-start gap-3">
                  <span dir="ltr" aria-hidden className="telemetry pt-2 text-primary/60">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <StatTile
                    icon={fact.icon}
                    value={t(fact.valueKey)}
                    label={t(fact.labelKey)}
                    tintVar={fact.tintVar}
                    variant="rail"
                  />
                </div>
              </div>
            ))}
          </div>
        </Reveal>
      </div>
    </section>
  );
}
