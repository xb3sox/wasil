"use client";

import { useCallback } from "react";

import { useTranslation } from "@workspace/i18n";

import { failureReasonKey } from "../lib/knowledge";

/** A failure reason from the knowledge API, in the user's language. */
export function useReasonText() {
  const { t } = useTranslation("dashboard");
  return useCallback(
    (message: string | null | undefined) => {
      const key = failureReasonKey(message);
      return key ? t(`agents.sources.reason.${key}`) : (message ?? "");
    },
    [t],
  );
}
