import { Icons } from "@workspace/ui-web/icons";

import { claimKey, claims } from "~/config/claims";
import { pathsConfig } from "~/config/paths";
import { getTranslation } from "~/lib/i18n";
import { TurboLink } from "~/modules/common/turbo-link";

import { Container, SectionTitle } from "./primitives";

/**
 * Security and data (#271, section 9), in the night band. Only statements the
 * product does today, each backed by code:
 * - isolation: workspace routes check membership (api `enforceMembership`);
 * - domains: the widget refuses origins off the agent's allow-list
 *   (api widget router, `widget.origin_not_allowed`);
 * - sources: sources can be removed (api knowledge router, delete source);
 * - abuse: public chat requests are rate-limited (api abuse service).
 * No compliance badges or "compliant" wording (LANDING_PAGE_AND_MARKETING.md);
 * the note follows the `pdplReviewed` claim (docs/MARKETING_HONESTY.md).
 */
const ITEMS = [
  { key: "isolation", icon: Icons.Building },
  { key: "domains", icon: Icons.Globe2 },
  { key: "sources", icon: Icons.BookOpen },
  { key: "abuse", icon: Icons.Gauge },
] as const;

export const Security = async () => {
  const { t } = await getTranslation({ ns: "marketing" });

  return (
    <section
      id="security"
      aria-labelledby="security-title"
      className="night dark scroll-mt-20 py-20 sm:py-28"
    >
      <Container className="flex flex-col gap-12">
        <div className="reveal grid gap-5 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)] lg:items-end lg:gap-16">
          <SectionTitle
            id="security-title"
            text={t("landing.security.title")}
          />
          <p className="text-muted-foreground max-w-xl text-base text-pretty sm:text-lg">
            {t("landing.security.body")}
          </p>
        </div>

        <ul className="bg-border grid gap-px overflow-hidden rounded-2xl border sm:grid-cols-2 lg:grid-cols-4">
          {ITEMS.map(({ key, icon: Icon }) => (
            <li
              key={key}
              className="reveal bg-background flex flex-col gap-3 p-6 sm:p-7"
            >
              <span className="flex size-10 items-center justify-center rounded-lg border text-(--brand-highlight)">
                <Icon aria-hidden className="size-5" />
              </span>
              <h3 className="font-heading text-lg font-semibold">
                {t(`landing.security.items.${key}.title`)}
              </h3>
              <p className="text-muted-foreground text-sm text-pretty">
                {t(`landing.security.items.${key}.body`)}
              </p>
            </li>
          ))}
        </ul>

        <p className="text-muted-foreground flex max-w-3xl items-start gap-2 text-sm text-pretty">
          <Icons.Info aria-hidden className="mt-0.5 size-4 shrink-0" />
          <span>
            {t(claimKey("landing.security.note", claims.pdplReviewed))}{" "}
            <TurboLink
              href={pathsConfig.marketing.legal("privacy-policy")}
              className="text-foreground font-medium underline underline-offset-4"
            >
              {t("landing.security.link")}
            </TurboLink>
          </span>
        </p>
      </Container>
    </section>
  );
};
