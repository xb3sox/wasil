"use client";

/* ── Solutions by industry ───────────────────────────────────────── */

import { Briefcase, Building2, CalendarCheck, ShoppingCart, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { useI18n } from "@/lib/i18n";
import { IconTile, Reveal, SectionHead, TILE_SURFACE } from "./shared";

const SOLUTIONS: {
  icon: LucideIcon;
  titleKey: string;
  descKey: string;
  qKey: string;
  aKey: string;
}[] = [
  { icon: ShoppingCart, titleKey: "landing.solEcomTitle", descKey: "landing.solEcomDesc", qKey: "landing.solEcomQ", aKey: "landing.solEcomA" },
  { icon: Building2, titleKey: "landing.solRealtorTitle", descKey: "landing.solRealtorDesc", qKey: "landing.solRealtorQ", aKey: "landing.solRealtorA" },
  { icon: Briefcase, titleKey: "landing.solProTitle", descKey: "landing.solProDesc", qKey: "landing.solProQ", aKey: "landing.solProA" },
  { icon: CalendarCheck, titleKey: "landing.solApptTitle", descKey: "landing.solApptDesc", qKey: "landing.solApptQ", aKey: "landing.solApptA" },
];

export function Solutions() {
  const { t } = useI18n();
  return (
    <section id="solutions" tabIndex={-1} className="scroll-mt-24 py-16 md:py-24 focus-visible:outline-none">
      <div className="mx-auto max-w-7xl px-4">
        <SectionHead
          eyebrow={t("landing.solutionsEyebrow")}
          title={t("landing.solutionsTitle")}
          sub={t("landing.solutionsSub")}
        />
        {/* lg pairs / xl quads — four-up at lg squeezed the Q/A exchange into
            ~250px columns; two-up reads, xl restores the density (WAVE-F). */}
        <div className="mt-12 grid gap-5 md:grid-cols-2 lg:grid-cols-2 xl:grid-cols-4">
          {SOLUTIONS.map((s, i) => (
            <Reveal key={s.titleKey} delay={i * 0.06} className="h-full">
              <article className={cn(TILE_SURFACE, "flex flex-col p-6")}>
                <IconTile icon={s.icon} />
                <h3 className="mt-4 text-lg font-bold">{t(s.titleKey)}</h3>
                {/* min-h guard: the shortest description (realtor) left the
                    Q/A exchanges misaligned across the row (WAVE-F). */}
                <p className="mt-2 min-h-[3rem] text-sm leading-relaxed text-muted-foreground">{t(s.descKey)}</p>
                {/* Mini live scenario — customer asks (inline-start), agent
                    answers (inline-end). Logical classes keep it RTL-safe;
                    mt-auto pins the exchange to the card bottom so all four
                    align despite differing copy lengths. NOT aria-hidden:
                    this is real product copy (the Q/A demonstrates the
                    agent's behavior) — screen readers get it like everyone
                    else (ISSUE-089 audit). */}
                <div className="mt-auto flex flex-col gap-2 pt-5">
                  {/* Customer bubble surface unified with the features bento
                      (bg-card + border, WAVE-F). */}
                  <p className="w-fit max-w-[85%] rounded-2xl rounded-es-md border bg-card px-3 py-1.5 text-xs leading-relaxed">
                    {t(s.qKey)}
                  </p>
                  <p className="ms-auto w-fit max-w-[85%] rounded-2xl rounded-ee-md bg-primary px-3 py-1.5 text-xs leading-relaxed text-primary-foreground">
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
