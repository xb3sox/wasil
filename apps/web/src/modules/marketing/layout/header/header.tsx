"use client";

import { useTranslation } from "@workspace/i18n";
import { Icons } from "@workspace/ui-web/icons";

import { pathsConfig } from "~/config/paths";
import { ThemeControls } from "~/modules/common/theme";
import { TurboLink } from "~/modules/common/turbo-link";
import { CtaButton } from "~/modules/marketing/layout/cta-button";

import { MobileNavigation } from "./navigation/mobile-navigation";
import { Navigation } from "./navigation/navigation";

import type { Session } from "~/lib/auth/client";

const links = [
  { label: "marketing:nav.how", href: `${pathsConfig.index}#how-it-works` },
  { label: "marketing:nav.faq", href: `${pathsConfig.index}#faq` },
  { label: "marketing:contact.label", href: pathsConfig.marketing.contact },
] as const;

export const Header = ({
  initialSession,
}: {
  initialSession: Session | null;
}) => {
  const { t } = useTranslation("common");
  return (
    <header className="bg-background/80 sticky inset-0 top-(--banner-height,0px) z-40 w-full py-3 backdrop-blur-sm">
      <div className="mx-auto flex w-full max-w-6xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <TurboLink
          href={pathsConfig.index}
          className="flex shrink-0 items-center gap-3"
          aria-label={t("home")}
        >
          <Icons.Logo className="text-primary h-8" />
          <Icons.LogoText className="text-foreground h-4" />
        </TurboLink>

        <Navigation links={links} />

        <div className="flex items-center justify-center lg:gap-2">
          <ThemeControls />
          <CtaButton
            className="hidden lg:inline-flex"
            initialSession={initialSession}
          />
          <MobileNavigation links={links} initialSession={initialSession} />
        </div>
      </div>
    </header>
  );
};
