"use client";

/* ── FAQ ─────────────────────────────────────────────────────────── */

import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { useI18n } from "@/lib/i18n";
import { Reveal, SectionHead } from "./shared";

const FAQ_KEYS = [
  { q: "landing.faqQ1", a: "landing.faqA1" },
  { q: "landing.faqQ2", a: "landing.faqA2" },
  { q: "landing.faqQ3", a: "landing.faqA3" },
  { q: "landing.faqQ4", a: "landing.faqA4" },
  { q: "landing.faqQ5", a: "landing.faqA5" },
] as const;

export function Faq() {
  const { t } = useI18n();
  // Two independent single-open accordions side by side (3 + 2) — CSS
  // columns/journal layout breaks Radix accordion item borders, and one
  // tall single column wasted half the viewport on lg.
  const columns = [FAQ_KEYS.slice(0, 3), FAQ_KEYS.slice(3)];
  return (
    <section id="faq" tabIndex={-1} className="scroll-mt-24 py-16 md:py-24 focus-visible:outline-none">
      <div className="mx-auto max-w-7xl px-4">
        <SectionHead eyebrow={t("landing.faqEyebrow")} title={t("landing.faqTitle")} />
        <Reveal className="mx-auto mt-10 max-w-5xl">
          <div className="grid items-start gap-5 lg:grid-cols-2">
            {columns.map((col, c) => (
              <Accordion
                key={c}
                type="single"
                collapsible
                className="rounded-2xl border bg-card px-5"
              >
                {col.map((item) => (
                  <AccordionItem key={item.q} value={item.q}>
                    {/* text-sm: the only off-token font size on the page
                        (text-[15px]) — normalized to the type scale. */}
                    <AccordionTrigger className="text-start text-sm font-semibold hover:no-underline">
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
      </div>
    </section>
  );
}
