"use client";

import { useTranslation } from "@workspace/i18n";
import { cn } from "@workspace/ui";
import { buttonVariants } from "@workspace/ui-web/button";

import { pathsConfig } from "~/config/paths";
import { authClient, type Session } from "~/lib/auth/client";
import { TurboLink } from "~/modules/common/turbo-link";

/** Sign-up for visitors, the dashboard for signed-in users. */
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
  authClient.hydrateSession(initialSession);
  const { data, isPending, isRefetching } = authClient.useSession();
  const session = isPending && !isRefetching ? initialSession : data;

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
