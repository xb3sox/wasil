import { Icons } from "@workspace/ui-web/icons";

import { appConfig } from "~/config/app";
import { pathsConfig } from "~/config/paths";
import { getTranslation } from "~/lib/i18n";
import { I18nControls } from "~/modules/common/i18n/controls";
import { TurboLink } from "~/modules/common/turbo-link";
import { FooterNavigation } from "~/modules/marketing/layout/footer/navigation";
import { StatusIndicator } from "~/modules/marketing/layout/status-indicator";

export const Footer = async () => {
  const { t } = await getTranslation({
    ns: ["common", "marketing", "billing"],
  });

  return (
    <footer className="mt-auto w-full border-t px-4 pt-12 pb-8 sm:px-6 md:pt-16 lg:px-8">
      <div className="mx-auto w-full max-w-6xl">
        <div className="flex w-full flex-col items-start justify-between gap-10 md:gap-16 lg:flex-row lg:gap-24 xl:gap-32">
          <div className="flex max-w-xs flex-col items-start gap-4">
            <TurboLink
              href={pathsConfig.index}
              className="flex shrink-0 items-center gap-3"
              aria-label={t("common:home")}
            >
              <Icons.Logo className="text-primary h-8" />
              <Icons.LogoText className="text-foreground h-4" />
            </TurboLink>

            <p className="text-muted-foreground text-sm text-pretty">
              {t("landing.footer.tagline")}
            </p>

            <I18nControls />
          </div>

          <FooterNavigation />
        </div>
        <div className="mt-10 border-t pt-6">
          <div className="flex flex-col items-center justify-between gap-4 sm:flex-row">
            <div className="flex flex-col items-center gap-2 sm:items-start">
              <p className="text-muted-foreground text-sm">
                {/* oxlint-disable-next-line i18next/no-literal-string */}
                &copy; {new Date().getFullYear()} {appConfig.name}.{" "}
                {t("legal.copyright")}.
              </p>
              <StatusIndicator />
            </div>

            <div className="flex flex-col items-center gap-1 sm:items-end">
              <p className="text-muted-foreground text-xs sm:pe-0.5">
                {`v${appConfig.version}`}
              </p>
            </div>
          </div>
        </div>
      </div>
    </footer>
  );
};
