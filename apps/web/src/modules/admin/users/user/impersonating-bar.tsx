"use client";

import { useMutation } from "@tanstack/react-query";
import { useRouter } from "next/navigation";

import { useTranslation } from "@workspace/i18n";
import { Button } from "@workspace/ui-web/button";
import { Spinner } from "@workspace/ui-web/spinner";

import { pathsConfig } from "~/config/paths";
import { authClient } from "~/lib/auth/client";
import { admin } from "~/modules/admin/lib/api";

/** Loaded only while impersonating: the admin API client stays out of every other page's bundle. */
export const ImpersonatingBar = () => {
  const { t } = useTranslation("common");
  const session = authClient.useSession();
  const router = useRouter();

  const userId = session.data?.user.id;

  const stop = useMutation({
    ...admin.mutations.users.stopImpersonating,
    onSuccess: async () => {
      await session.refetch();
      router.replace(
        userId
          ? pathsConfig.admin.users.user(userId)
          : pathsConfig.admin.users.index,
      );
    },
  });

  return (
    <div className="bg-primary fixed start-0 top-0 z-50 flex h-10 w-full items-center justify-center gap-2 px-4">
      <span className="text-primary-foreground truncate text-sm">
        {t("impersonating")}{" "}
        <span className="font-medium">{session.data?.user.email}</span>
      </span>

      <Button
        variant="outline"
        onClick={() => stop.mutate()}
        disabled={stop.isPending}
        size="sm"
        className="h-6 px-2 text-xs"
      >
        {stop.isPending ? <Spinner className="size-3" /> : "End"}
      </Button>
    </div>
  );
};
