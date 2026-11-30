import { buttonVariants } from "@workspace/ui-web/button";
import { Icons } from "@workspace/ui-web/icons";

import { getSession } from "~/lib/auth/server";
import { getTranslation } from "~/lib/i18n";
import { CtaButton } from "~/modules/marketing/layout/cta-button";

import { HeroDemo } from "./hero-demo";
import { Container } from "./primitives";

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
      <Container className="grid grid-cols-1 items-center gap-12 pt-10 pb-16 sm:pt-14 md:pb-20 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] lg:gap-16 lg:pt-20 lg:pb-28">
        <div className="flex flex-col items-start gap-6">
          <p className="bg-ai text-ai-foreground inline-flex items-center gap-2 rounded-full px-3 py-1 text-sm font-medium">
            <Icons.Bot aria-hidden className="size-4" />
            {t("landing.hero.eyebrow")}
          </p>
          <h1
            id="hero-title"
            className="text-[2.5rem] leading-[1.08] font-bold tracking-tight text-balance sm:text-5xl xl:text-[3.5rem] rtl:leading-[1.3]"
          >
            {t("landing.hero.title")}
          </h1>
          <p className="text-muted-foreground max-w-xl text-lg text-pretty sm:text-xl">
            {t("landing.hero.subtitle")}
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
