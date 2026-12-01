"use client";

import { useTranslation } from "@workspace/i18n";
import { cn } from "@workspace/ui";
import { buttonVariants } from "@workspace/ui-web/button";

import { pathsConfig } from "~/config/paths";
import { TurboLink } from "~/modules/common/turbo-link";

import type { Session } from "~/lib/auth/client";

/**
 * Sign-up for visitors, the dashboard for signed-in users. The session comes
 * from the marketing layout (read per request on the server), so marketing
 * pages do not ship or start the auth client.
 */
export const CtaButton = ({
  initialSession,
  label,
  ...props
}: Omit<React.ComponentProps<typeof TurboLink>, "href"> & {
  initialSession: Session | null;
  /** Text for signed-out visitors; defaults to the generic "Start free". */
  label?: string;
}) => {
  const { t } = useTranslation(["common", "marketing"]);
  const session = initialSession;

  return (
    <TurboLink
      {...props}
      href={
        session?.session
          ? pathsConfig.dashboard.user.index
          : pathsConfig.auth.register
      }
      className={cn(buttonVariants(), props.className)}
    >
      {session?.session ? t("dashboard") : (label ?? t("cta.button"))}
    </TurboLink>
  );
};
