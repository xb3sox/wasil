"use client";

/* ── FAQ — split layout with a sticky help card ──────────────────── */

import Link from "next/link";
import { LifeBuoy } from "lucide-react";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n";
import { FAQ_KEYS } from "@/lib/i18n/dicts/marketing";
import { Reveal, SECTION_WRAP, SectionHead } from "./shared";

// ISSUE-109 A1-19: the FAQ pairs come from the shared FAQ_KEYS export in the
// marketing dict (suffix keys — prefixed with "landing." at render time), so
// the rendered accordion and the FAQPage JSON-LD (lib/server/seo.ts) can
// never drift apart. The dict is a pure data module — safe to import from a
// client component (already in the client bundle via the i18n engine).

export function Faq() {
  const { t } = useI18n();
  // REV-B #8: the FAQ was a centered text wall with a bare bottom escape
  // hatch; it is now a split layout — the questions own the reading column,
  // and the help card rides alongside (sticky at lg, static below the
  // accordion on mobile). R1 rationale stays: FAQ sits directly beneath
  // pricing to absorb objections where they arise. type="multiple" stays:
  // users can compare answers while scrolled (WAVE-F).
  return (
    <section
      id="faq"
      tabIndex={-1}
      className="scroll-mt-24 bg-muted border-y border-border/60 py-16 md:py-24"
    >
      {/* Band visibility (REV-B #8): bg-muted/40 read as paper on some
          viewports; solid muted + hairline borders restore the band edge
          between paper pricing and the paper final CTA. */}
      <div className={SECTION_WRAP}>
        <SectionHead eyebrow={t("landing.faqEyebrow")} title={t("landing.faqTitle")} />
        <div className="lg:grid lg:grid-cols-[1fr_300px] lg:items-start lg:gap-8">
          {/* Reading column — full width (the grid constrains it at lg;
              mobile keeps one uninterrupted scan line). */}
          <Reveal className="mt-10">
            {/* defaultValue opens the first item (Quick-Wins): an all-closed
                accordion reads as a dead wall above the fold; the #1
                objection answer should be visible without a click. */}
            <Accordion
              type="multiple"
              defaultValue={[FAQ_KEYS[0].q]}
              className="rounded-2xl border bg-card px-5"
            >
              {FAQ_KEYS.map((item) => (
                <AccordionItem key={item.q} value={item.q} className="border-border/70">
                  {/* ISSUE-127 P18: the item divider sits at /70 — the kit's bare
                      not-last:border-b inherits full-strength --border from the
                      global base, a step heavier than the page's internal
                      hairline tier (comparison rows + pricing checklists are
                      /70; P17 normalized the console footer for the same
                      reason). Outer frame stays full-strength (tile grammar). */}
                  {/* text-base (A1-26): the questions are the scanning surface
                      — they lead the text-sm answers on the type scale. The kit
                      chevron carries ms-auto (inline-end), so it rides the
                      correct edge in RTL and rotates via aria-expanded. */}
                  <AccordionTrigger className="rounded-lg text-start text-base font-semibold transition-colors hover:bg-accent/50 hover:no-underline">
                    {t(`landing.${item.q}`)}
                  </AccordionTrigger>
                  <AccordionContent className="text-sm leading-loose text-muted-foreground">
                    {t(`landing.${item.a}`)}
                  </AccordionContent>
                </AccordionItem>
              ))}
            </Accordion>
          </Reveal>
          {/* Help card (REV-B #8) — the escape hatch promoted from a bare
              bottom block into a side card: faqSub introduces the /help CTA.
              ISSUE-127 P9 collapsed the stacked chrome (IconTile chip +
              divider + 5-minute line — three elements saying "help") into
              one quiet composition: small inline icon, one line, one CTA.
              The 5-minute fact stays in the hero's trust row, so nothing
              is lost page-wide. lg:sticky sits on the grid item (this
              Reveal) so the card can travel the accordion's height;
              lg:items-start on the grid keeps the item content-high for
              that travel. */}
          <Reveal delay={0.06} className="mt-8 lg:sticky lg:top-24 lg:mt-0">
            <div className="flex flex-col gap-3 rounded-2xl border bg-card p-6">
              <p className="flex items-center gap-2 text-sm font-semibold">
                <LifeBuoy className="size-4 shrink-0 text-primary" aria-hidden />
                {t("landing.faqSub")}
              </p>
              <Button variant="outline" className="h-11 w-full rounded-full px-5 font-semibold" asChild>
                <Link href="/help">{t("nav.help")}</Link>
              </Button>
            </div>
          </Reveal>
        </div>
      </div>
    </section>
  );
}
