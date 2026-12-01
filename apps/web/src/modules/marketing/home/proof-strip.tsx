import { Icons } from "@workspace/ui-web/icons";

import { getTranslation } from "~/lib/i18n";

import { Container } from "./primitives";

const ITEMS = [
  { key: "rtl", icon: Icons.Languages },
  { key: "sources", icon: Icons.BookOpen },
  { key: "unsure", icon: Icons.MessageCircleQuestion },
  { key: "install", icon: Icons.Code },
] as const;

/**
 * Proof strip (#271, section 2): what is true of the product today, in four
 * short facts. No customer logos or usage numbers: there are none to show
 * yet. Hairline-divided strip, structure after blocks.so `stats-02` (MIT),
 * ported to logical borders.
 */
export const ProofStrip = async () => {
  const { t } = await getTranslation({ ns: "marketing" });

  return (
    <section aria-labelledby="proof-title" className="border-y">
      <h2 id="proof-title" className="sr-only">
        {t("landing.proof.label")}
      </h2>
      <Container className="px-0 sm:px-0 lg:px-0">
        <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:border-x">
          {ITEMS.map(({ key, icon: Icon }) => (
            <li
              key={key}
              className="reveal flex flex-col gap-2 border-b px-4 py-6 last:border-b-0 sm:px-6 sm:max-lg:nth-[odd]:border-e sm:max-lg:nth-last-[-n+2]:border-b-0 lg:border-b-0 lg:px-6 lg:py-8 lg:not-last:border-e"
            >
              <Icon aria-hidden className="text-primary size-5" />
              <h3 className="font-heading text-base font-semibold">
                {t(`landing.proof.items.${key}.title`)}
              </h3>
              <p className="text-muted-foreground text-sm text-pretty">
                {t(`landing.proof.items.${key}.body`)}
              </p>
            </li>
          ))}
        </ul>
      </Container>
    </section>
  );
};
