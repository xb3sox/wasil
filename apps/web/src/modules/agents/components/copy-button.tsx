"use client";

import { useEffect, useRef, useState } from "react";

import { useTranslation } from "@workspace/i18n";
import { Button } from "@workspace/ui-web/button";
import { Icons } from "@workspace/ui-web/icons";

import { copyToClipboard } from "../lib/deploy";

const FEEDBACK_MS = 3000;

/**
 * Copy button with a polite live region so screen readers hear the result.
 * `label` is the accessible name (it starts with the visible "Copy").
 */
export function CopyButton({ text, label }: { text: string; label: string }) {
  const { t } = useTranslation("dashboard");
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const onClick = async () => {
    const ok = await copyToClipboard(text);
    setState(ok ? "copied" : "failed");
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setState("idle"), FEEDBACK_MS);
  };

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        aria-label={label}
        disabled={!text}
        onClick={() => void onClick()}
      >
        {state === "copied" ? (
          <Icons.Check aria-hidden="true" />
        ) : (
          <Icons.Copy aria-hidden="true" />
        )}
        {t("agents.deploy.copy")}
      </Button>
      <span role="status" aria-live="polite" className="sr-only">
        {state === "copied" && t("agents.deploy.copied")}
        {state === "failed" && t("agents.deploy.copyFailed")}
      </span>
      {state === "copied" && (
        <span className="text-success text-xs" aria-hidden="true">
          {t("agents.deploy.copied")}
        </span>
      )}
      {state === "failed" && (
        <span className="text-destructive text-xs" aria-hidden="true">
          {t("agents.deploy.copyFailed")}
        </span>
      )}
    </>
  );
}
