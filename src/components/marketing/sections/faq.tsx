"use client";

/* ── FAQ ─────────────────────────────────────────────────────────── */

import Link from "next/link";
import { LifeBuoy } from "lucide-react";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n";
import { Reveal, SectionHead } from "./shared";

const FAQ_KEYS = [
  { q: "landing.faqQ1", a: "landing.faqA1" },
  { q: "landing.faqQ2", a: "landing.faqA2" },
  { q: "landing.faqQ3", a: "landing.faqA3" },
  { q: "landing.faqQ4", a: "landing.faqA4" },
  { q: "landing.faqQ5", a: "landing.faqA5" },
  { q: "landing.faqQ6", a: "landing.faqA6" },
] as const;

export function Faq() {
  const { t } = useI18n();
  // Two independent accordions side by side (3 + 2) — CSS columns/journal
  // layout breaks Radix accordion item borders, and one tall single column
  // wasted half the viewport on lg. type="multiple" (WAVE-F): with two
  // separate single-open groups, opening Q4 silently closed a neighbour;
  // multiple lets users compare answers across the two columns.
  const columns = [FAQ_KEYS.slice(0, 3), FAQ_KEYS.slice(3)];
  return (
    <section
      id="faq"
      tabIndex={-1}
      className="scroll-mt-24 border-t border-border/60 py-20 focus-visible:outline-none md:py-28"
    >
      <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
        {/* faqSub moved out of the head: it is the escape-hatch line, so it
            lives directly above the /help CTA it introduces. */}
        <SectionHead eyebrow={t("landing.faqEyebrow")} title={t("landing.faqTitle")} />
        <Reveal className="mx-auto mt-10 max-w-5xl">
          <div className="grid items-start gap-5 lg:grid-cols-2">
            {columns.map((col, c) => (
              <Accordion
                key={c}
                type="multiple"
                className="rounded-2xl border bg-card px-5"
              >
                {col.map((item) => (
                  <AccordionItem key={item.q} value={item.q}>
                    {/* text-sm: the only off-token font size on the page
                        (text-[15px]) — normalized to the type scale. The kit
                        chevron carries ms-auto (inline-end), so it rides the
                        correct edge in RTL and rotates via aria-expanded. */}
                    <AccordionTrigger className="rounded-lg text-start text-sm font-semibold transition-colors hover:bg-accent/50 hover:no-underline">
                      {t(item.q)}
                    </AccordionTrigger>
                    <AccordionContent className="text-sm leading-loose text-muted-foreground">
                      {t(item.a)}
                    </AccordionContent>
                  </AccordionItem>
                ))}
              </Accordion>
            ))}
          </div>
        </Reveal>
        {/* Escape hatch to the Help Center — the FAQ answers 5 questions; the
            route page carries the full categorized set. Promoted from a bare
            text link to a proper secondary CTA: the faqSub line sets the
            context, the pill button is the action (O4 conversion cadence —
            every scroll stretch ends with a reachable ask). */}
        <Reveal className="mt-8 flex flex-col items-center gap-3 text-center">
          <p className="text-sm text-muted-foreground">{t("landing.faqSub")}</p>
          <Button variant="outline" className="h-10 rounded-full px-5 font-semibold" asChild>
            <Link href="/help">
              <LifeBuoy aria-hidden />
              {t("nav.help")}
            </Link>
          </Button>
        </Reveal>
      </div>
    </section>
  );
}
