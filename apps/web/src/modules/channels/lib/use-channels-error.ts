"use client";

import { useCallback } from "react";

import { useTranslation } from "@workspace/i18n";

import { authClient } from "~/lib/auth/client";
import { RecordsApiError } from "~/modules/common/records/errors";

import { channelsErrorKey } from "./state";

/** Turns any channels API failure into the translated sentence to show. */
export function useChannelsErrorText() {
  const { t } = useTranslation("dashboard");
  const { data: session } = authClient.useSession();
  return useCallback(
    (error: unknown) => {
      const key = channelsErrorKey(
        error instanceof RecordsApiError
          ? { status: error.status, code: error.code }
          : {},
        session?.user.emailVerified,
      );
      return t(`channels.errors.${key}`);
    },
    [session?.user.emailVerified, t],
  );
}
