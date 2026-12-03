"use client";

import { useMutation } from "@tanstack/react-query";

import { useTranslation } from "@workspace/i18n";
import { Button } from "@workspace/ui-web/button";
import { Icons } from "@workspace/ui-web/icons";
import { Spinner } from "@workspace/ui-web/spinner";

import { pathsConfig } from "~/config/paths";
import { authClient } from "~/lib/auth/client";
import { useLocaleRouter } from "~/modules/common/hooks/use-locale-router";

import { auth } from "../lib/api";

interface AnonymousLoginProps {
  readonly redirectTo?: string;
}

export const AnonymousLogin = ({
  redirectTo = pathsConfig.dashboard.user.index,
}: AnonymousLoginProps) => {
  const router = useLocaleRouter();
  const { t } = useTranslation("auth");
  const { data: session } = authClient.useSession();

  const signIn = useMutation({
    ...auth.mutations.signIn.anonymous,
    onSuccess: () => {
      router.replace(redirectTo);
    },
  });

  const handleClick = () => {
    if (session?.user?.isAnonymous) {
      router.replace(redirectTo);
      return;
    }

    signIn.mutate(undefined);
  };

  return (
    <Button
      variant="outline"
      className="gap-2"
      size="lg"
      type="button"
      disabled={signIn.isPending}
      onClick={handleClick}
    >
      {signIn.isPending ? (
        <Spinner />
      ) : (
        <>
          <Icons.UserRound className="size-4" />
          {t("login.anonymous.cta")}
        </>
      )}
    </Button>
  );
};
