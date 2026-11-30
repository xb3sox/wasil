"use client";

import { Trans, useTranslation } from "@workspace/i18n";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@workspace/ui-web/accordion";

import { pathsConfig } from "~/config/paths";
import { TurboLink } from "~/modules/common/turbo-link";

import { Container, SectionIntro } from "./primitives";

/** Order follows the buyer's objections: price, Arabic, trust, setup. */
export const FAQ_ITEMS = [
  "price",
  "arabic",
  "unknown",
  "sources",
  "data",
  "setup",
  "whatsapp",
  "handoff",
] as const;

export const Faq = () => {
  const { t } = useTranslation("marketing");

  return (
    <section
      id="faq"
      aria-labelledby="faq-title"
      className="bg-muted/40 scroll-mt-20 border-y py-16 sm:py-24"
    >
      <Container className="grid grid-cols-1 gap-10 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:gap-16">
        <div className="flex flex-col gap-4">
          <SectionIntro
            id="faq-title"
            eyebrow={t("landing.faq.eyebrow")}
            title={t("landing.faq.title")}
          />
          <p className="text-muted-foreground">
            {t("landing.faq.more")}{" "}
            <TurboLink
              href={pathsConfig.marketing.contact}
              className="text-primary font-medium underline underline-offset-4"
            >
              {t("landing.faq.moreLink")}
            </TurboLink>
          </p>
        </div>

        <Accordion className="bg-card rounded-xl border px-5 shadow-sm sm:px-6">
          {FAQ_ITEMS.map((item) => (
            <AccordionItem key={item} value={item}>
              <AccordionTrigger className="focus-visible:outline-ring py-5 text-base font-semibold hover:no-underline focus-visible:border-transparent focus-visible:ring-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid">
                {t(`landing.faq.items.${item}.q`)}
              </AccordionTrigger>
              <AccordionContent className="text-muted-foreground pb-5 text-base text-pretty">
                <p>
                  <Trans
                    i18nKey={`marketing:landing.faq.items.${item}.a`}
                    components={{
                      policy: (
                        <TurboLink
                          href={pathsConfig.marketing.legal("privacy-policy")}
                          className="text-primary font-medium"
                        />
                      ),
                    }}
                  />
                </p>
              </AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </Container>
    </section>
  );
};
