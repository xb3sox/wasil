import { buttonVariants } from "@workspace/ui-web/button";

import { pathsConfig } from "~/config/paths";
import { getSession } from "~/lib/auth/server";
import { getTranslation } from "~/lib/i18n";
import { TurboLink } from "~/modules/common/turbo-link";
import { CtaButton } from "~/modules/marketing/layout/cta-button";
import { Section } from "~/modules/marketing/layout/section";

export const Hero = async () => {
  const { t } = await getTranslation();
  const session = await getSession();

  return (
    <Section id="hero" className="gap-6 sm:gap-6 md:gap-6 lg:gap-6">
      <h1 className="mt-4 text-center text-5xl leading-[0.95] font-semibold tracking-tighter text-balance sm:text-6xl md:text-7xl">
        {t("product.title")}
      </h1>
      <p className="text-muted-foreground mx-auto mb-3 max-w-[560px] text-center text-lg leading-[26px] text-balance sm:text-xl">
        {t("product.description")}
      </p>
      <div className="mx-auto flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:gap-3">
        <CtaButton initialSession={session} />

        <TurboLink
          href={pathsConfig.marketing.contact}
          className={buttonVariants({ variant: "outline" })}
        >
          {t("contact.cta")}
        </TurboLink>
      </div>
    </Section>
  );
};
