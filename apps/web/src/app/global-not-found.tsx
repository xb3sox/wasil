import "~/assets/styles/globals.css";
import { appConfig } from "~/config/app";
import { getTranslation } from "~/lib/i18n";
import { Providers } from "~/lib/providers/providers";
import { BaseLayout } from "~/modules/common/layout/base";
import { NotFound } from "~/modules/common/not-found";

import type { Metadata } from "next";

/** Outside any `[locale]` route, so it speaks the default language. */
export const generateMetadata = async (): Promise<Metadata> => {
  const { t } = await getTranslation({ locale: appConfig.locale });
  return {
    title: t("common:error.notFound"),
    robots: { index: false, follow: false },
  };
};

export default function GlobalNotFound() {
  return (
    <BaseLayout locale={appConfig.locale}>
      <Providers locale={appConfig.locale}>
        <NotFound locale={appConfig.locale} />
      </Providers>
    </BaseLayout>
  );
}
