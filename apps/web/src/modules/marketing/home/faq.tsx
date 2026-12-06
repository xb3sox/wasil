import { Trans } from "@workspace/i18n";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@workspace/ui-web/accordion";

import { claims } from "~/config/claims";
import { pathsConfig } from "~/config/paths";
import { getTranslation } from "~/lib/i18n";
import { TurboLink } from "~/modules/common/turbo-link";

import { FAQ_ITEMS, faqAnswerKey } from "./faq-items";
import { Container, SectionTitle } from "./primitives";

/**
 * FAQ (#271, section 11). Server-rendered; the Accordion primitive is the
 * only client code here. A sticky title column beside a ruled list, no card:
 * structure ported from Tailark veil `faqs/two` (github.com/tailark/blocks,
 * MIT, (c) 2025 Irung), to logical properties.
 */
export const Faq = async () => {
  const { t, i18n } = await getTranslation({ ns: "marketing" });

  return (
    <section
      id="faq"
      aria-labelledby="faq-title"
      className="scroll-mt-20 py-20 sm:py-28"
    >
      <Container className="grid grid-cols-1 gap-10 lg:grid-cols-[minmax(0,0.75fr)_minmax(0,1.25fr)] lg:gap-16">
        <div className="flex flex-col gap-4 lg:sticky lg:top-28 lg:self-start">
          <SectionTitle id="faq-title" text={t("landing.faq.title")} />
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

        <Accordion className="border-t">
          {FAQ_ITEMS.map((item) => (
            <AccordionItem key={item} value={item} className="border-b">
              <AccordionTrigger className="focus-visible:outline-ring py-5 text-base font-semibold hover:no-underline focus-visible:border-transparent focus-visible:ring-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid sm:text-lg">
                {t(`landing.faq.items.${item}.q`)}
              </AccordionTrigger>
              <AccordionContent className="text-muted-foreground pb-5 text-base text-pretty">
                <p>
                  <Trans
                    i18n={i18n}
                    t={t}
                    i18nKey={faqAnswerKey(item, claims)}
                    components={{
                      policy: (
                        <TurboLink
                          href={pathsConfig.marketing.legal("privacy-policy")}
                          className="text-primary font-medium"
                        />
                      ),
                      security: (
                        <TurboLink
                          href={pathsConfig.marketing.security}
                          className="text-primary font-medium"
                        />
                      ),
                      contact: (
                        <TurboLink
                          href={pathsConfig.marketing.contact}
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
