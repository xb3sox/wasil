"use client";

/* ── Solutions by industry ───────────────────────────────────────── */

import { Briefcase, Building2, CalendarCheck, ShoppingCart, type LucideIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { useI18n } from "@/lib/i18n";
import { IconTile, Reveal, SECTION_WRAP, SectionHead, TILE_SURFACE } from "./shared";

const SOLUTIONS: {
  icon: LucideIcon;
  titleKey: string;
  descKey: string;
  qKey: string;
  aKey: string;
  /** Wizard template tag (landing.solTag*) — maps to the REAL agent
      templates in src/lib/agent-templates.ts (ecom / realtor / pro + the
      appointment-booking flow). Honest naming: the tag promises a template
      the wizard actually ships. */
  tagKey: string;
}[] = [
  { icon: ShoppingCart, titleKey: "landing.solEcomTitle", descKey: "landing.solEcomDesc", qKey: "landing.solEcomQ", aKey: "landing.solEcomA", tagKey: "landing.solTagEcom" },
  { icon: Building2, titleKey: "landing.solRealtorTitle", descKey: "landing.solRealtorDesc", qKey: "landing.solRealtorQ", aKey: "landing.solRealtorA", tagKey: "landing.solTagRealtor" },
  { icon: Briefcase, titleKey: "landing.solProTitle", descKey: "landing.solProDesc", qKey: "landing.solProQ", aKey: "landing.solProA", tagKey: "landing.solTagPro" },
  { icon: CalendarCheck, titleKey: "landing.solApptTitle", descKey: "landing.solApptDesc", qKey: "landing.solApptQ", aKey: "landing.solApptA", tagKey: "landing.solTagAppt" },
];

export function Solutions() {
  const { t } = useI18n();
  return (
    <section
      id="solutions"
      tabIndex={-1}
      className="scroll-mt-24 border-t border-border/60 py-20 md:py-28"
    >
      <div className={SECTION_WRAP}>
        <SectionHead
          eyebrow={t("landing.solutionsEyebrow")}
          title={t("landing.solutionsTitle")}
          sub={t("landing.solutionsSub")}
        />
        {/* ISSUE-108: pairs at every ≥sm breakpoint (was 4-up at xl) — the
            4-across row squeezed the Q/A exchanges into ~250px columns and
            made four identical tall cards read as one template (R2 audit:
            "most monotonous grammar on the page"). The 2×2 gives every
            vertical's unique scenario room to breathe; the showcase section
            below no longer repeats the e-commerce sample, so each pair now
            appears exactly once on the page. */}
        <div className="mt-12 grid gap-4 sm:grid-cols-2 md:gap-6">
          {SOLUTIONS.map((s, i) => (
            <Reveal key={s.titleKey} delay={i * 0.06} className="h-full">
              <article className={cn(TILE_SURFACE, "flex flex-col p-6")}>
                <IconTile icon={s.icon} />
                {/* Template tag above the title — ties the card to the real
                    agent-wizard template it provisions (honesty law). */}
                <Badge variant="outline" className="mt-4 w-fit">
                  {t(s.tagKey)}
                </Badge>
                <h3 className="mt-2.5 text-lg font-bold">{t(s.titleKey)}</h3>
                {/* min-h guard: the shortest description (realtor) left the
                    Q/A exchanges misaligned across the row (WAVE-F). */}
                <p className="mt-2 min-h-[3rem] text-sm leading-relaxed text-muted-foreground">{t(s.descKey)}</p>
                {/* Mini live scenario — conversation-card grammar (DESIGN-DECISIONS
                    §2 #5): customer bubble at inline-start with a start-start
                    tail corner, agent reply at inline-end tinted primary/10 with
                    a start-end tail. mt-auto pins the exchange to the card
                    bottom so all four align despite differing copy lengths.
                    NOT aria-hidden: this is real product copy (the Q/A
                    demonstrates the agent's behavior) — screen readers get it
                    like everyone else (ISSUE-089 audit). Mixed-direction
                    strings carry their own bidi marks in the dicts. */}
                <div className="mt-auto flex flex-col gap-2 pt-5">
                  <p className="w-fit max-w-[85%] rounded-2xl rounded-ss-sm border bg-card px-3 py-2 text-sm leading-relaxed shadow-sm">
                    {t(s.qKey)}
                  </p>
                  <p className="ms-auto w-fit max-w-[85%] rounded-2xl rounded-se-sm border border-primary/20 bg-primary/10 px-3 py-2 text-sm leading-relaxed text-foreground">
                    {t(s.aKey)}
                  </p>
                </div>
              </article>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}
