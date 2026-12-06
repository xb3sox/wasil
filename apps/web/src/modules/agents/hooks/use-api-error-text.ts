"use client";

import { useCallback } from "react";

import { useTranslation } from "@workspace/i18n";

import { authClient } from "~/lib/auth/client";

import { secretHostDenial } from "../actions/lib/secret-hosts";
import { ApiError, classifyApiError } from "../lib/api-error";

/** Turns any API failure into the translated sentence the create flow shows. */
export function useApiErrorText() {
  const { t } = useTranslation("dashboard");
  const { data: session } = authClient.useSession();
  return useCallback(
    (error: unknown) => {
      const denial = secretHostDenial(error);
      if (denial) {
        return denial.secret && denial.host
          ? t("agents.create.errors.secretHost", denial)
          : t("agents.create.errors.secretHostUnnamed");
      }
      const kind = classifyApiError(error, {
        emailVerified: session?.user.emailVerified,
      });
      const serverMessage = error instanceof ApiError ? error.message : "";
      switch (kind) {
        case "forbidden":
        case "server":
          // Already translated by the API (request locale) when it has a code.
          return serverMessage || t("agents.create.errors.server");
        default:
          return t(`agents.create.errors.${kind}`);
      }
    },
    [session?.user.emailVerified, t],
  );
}
