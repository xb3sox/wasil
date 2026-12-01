import { buttonVariants } from "@workspace/ui-web/button";
import { Icons } from "@workspace/ui-web/icons";

import { getSession } from "~/lib/auth/server";
import { getTranslation } from "~/lib/i18n";
import { CtaButton } from "~/modules/marketing/layout/cta-button";

import { HeroDemo } from "./hero-demo";
import { Container, TwoTone } from "./primitives";

/**
 * Hero (#271, section 1): a two-tone display headline whose words rise on
 * load (CSS only, the text is painted on the first frame), one short lede,
 * the CTAs, and the live chat card beside it.
 */
export const Hero = async () => {
  const [{ t }, session] = await Promise.all([
    getTranslation({ ns: "marketing" }),
    getSession(),
  ]);

  const trust = [
    t("landing.hero.trust.free"),
    t("landing.hero.trust.noCard"),
    t("landing.hero.trust.languages"),
  ];

  return (
    <section aria-labelledby="hero-title" className="relative overflow-hidden">
      <Container className="grid grid-cols-1 items-center gap-10 pt-10 pb-16 sm:pt-14 md:pb-20 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)] lg:gap-14 lg:pt-16 lg:pb-24">
        <div className="flex flex-col items-start gap-7">
          <h1
            id="hero-title"
            className="font-heading text-[2.75rem] leading-[1.05] font-semibold tracking-[-0.03em] text-balance sm:text-6xl xl:text-[4.5rem] rtl:text-[2.5rem] rtl:leading-[1.35] rtl:sm:text-5xl rtl:xl:text-[3.75rem]"
          >
            <TwoTone text={t("landing.hero.title")} animate />
          </h1>
          <p className="text-muted-foreground max-w-lg text-lg text-pretty sm:text-xl">
            {t("landing.hero.lede")}
          </p>
          <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
            <CtaButton
              initialSession={session}
              label={t("landing.hero.primaryCta")}
              className={buttonVariants({ size: "lg", className: "text-base" })}
            />
            <a
              href="#how-it-works"
              className={buttonVariants({
                size: "lg",
                variant: "outline",
                className: "text-base",
              })}
            >
              {t("landing.hero.secondaryCta")}
              <Icons.ArrowDown aria-hidden className="size-4" />
            </a>
          </div>
          <ul className="text-muted-foreground flex flex-wrap gap-x-5 gap-y-2 text-sm">
            {trust.map((item) => (
              <li key={item} className="inline-flex items-center gap-1.5">
                <Icons.Check aria-hidden className="text-primary size-4" />
                {item}
              </li>
            ))}
          </ul>
        </div>

        <HeroDemo />
      </Container>
    </section>
  );
};
