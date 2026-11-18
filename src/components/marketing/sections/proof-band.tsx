"use client";

/* ── Proof strip (capability stats directly under the hero) ──────── */

// ISSUE-108 D36c: the merged band splits — this surface keeps ONLY the four
// verified capability facts (now with icons as the visual anchor), tight
// under the hero as the early proof band (R1: proof placed early). The
// disclosed persona quotes moved to the mid-page Testimonials section; the
// pausable marquee retired with them (nothing moves → the WCAG 2.2.2
// pause machinery is no longer needed, and the motion budget calms down).
//
// Honesty law (UX-RESEARCH §2): stat values stay TEXTUAL capability facts —
// no count-up, no fabricated traction numerals.

import { Clock, Languages, MousePointerClick, Timer } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { Reveal, SECTION_WRAP, StatTile } from "./shared";

// The four verified platform capabilities, dict-pinned in both locales.
// Rendered 2-col on phones (vertical StatTiles — a horizontal icon+text row
// cannot fit "عربي/إنجليزي" in a ~170px card, the documented ISSUE-081 AR
// overflow), 4-col from lg. No heading: the tiles are self-describing facts
// and the section stays a quiet strip between hero and features.
const FACTS = [
  { icon: Timer, valueKey: "landing.fact1Value", labelKey: "landing.fact1Label" },
  { icon: Clock, valueKey: "landing.fact2Value", labelKey: "landing.fact2Label" },
  { icon: Languages, valueKey: "landing.fact3Value", labelKey: "landing.fact3Label" },
  { icon: MousePointerClick, valueKey: "landing.fact4Value", labelKey: "landing.fact4Label" },
] as const;

export function ProofBand() {
  const { t } = useI18n();
  return (
    /* Contrast band rhythm (DESIGN-DECISIONS §1.1): one bg-muted/40 band
       between the paper hero and the features section, bordered with
       hairlines; the hero's own fade line hands off at the top edge. A
       strip, not a full section — py-10/12 keeps it one glance tall. */
    <section className="border-y border-border/60 bg-muted/40 py-10 md:py-12">
      <div className={SECTION_WRAP}>
        <Reveal>
          <div className="grid grid-cols-2 gap-4 md:gap-6 lg:grid-cols-4">
            {FACTS.map((fact) => (
              <StatTile
                key={fact.valueKey}
                icon={fact.icon}
                value={t(fact.valueKey)}
                label={t(fact.labelKey)}
              />
            ))}
          </div>
        </Reveal>
      </div>
    </section>
  );
}
