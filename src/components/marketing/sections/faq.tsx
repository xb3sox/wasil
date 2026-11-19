"use client";

/* ── FAQ ─────────────────────────────────────────────────────────── */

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
  // ISSUE-108: one centered accordion (was two 3+3 columns) — Q&A reads
  // top-to-bottom in one scan line under the pricing section it serves
  // (R1: FAQ directly beneath pricing absorbs objections where they arise;
  // a single narrow column is the cleanest FAQ pattern). type="multiple"
  // stays: users can compare answers while scrolled (WAVE-F).
  return (
    <section
      id="faq"
      tabIndex={-1}
      className="scroll-mt-24 bg-muted/40 py-16 md:py-24"
    >
      <div className={SECTION_WRAP}>
        {/* faqSub moved out of the head: it is the escape-hatch line, so it
            lives directly above the /help CTA it introduces. */}
        <SectionHead eyebrow={t("landing.faqEyebrow")} title={t("landing.faqTitle")} />
        <Reveal className="mx-auto mt-10 max-w-3xl">
          <Accordion type="multiple" className="rounded-2xl border bg-card px-5">
            {FAQ_KEYS.map((item) => (
              <AccordionItem key={item.q} value={item.q}>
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
