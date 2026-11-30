"use client";

import { useTranslation } from "@workspace/i18n";
import { Alert, AlertDescription, AlertTitle } from "@workspace/ui-web/alert";
import { Icons } from "@workspace/ui-web/icons";

import { CopyButton } from "~/modules/agents/components/copy-button";

import { isPublicHttpsUrl } from "../lib/state";

const STEPS = ["step1", "step2", "step3", "step4", "step5"] as const;

function ValueBlock({
  label,
  value,
  copyLabel,
}: {
  label: string;
  value: string;
  copyLabel: string;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <p className="text-sm font-medium">{label}</p>
      <bdi dir="ltr" className="block">
        <code
          dir="ltr"
          aria-label={label}
          className="bg-muted block rounded-lg border p-3 text-start font-mono text-xs break-all"
        >
          {value}
        </code>
      </bdi>
      <div className="flex flex-wrap items-center gap-2">
        <CopyButton text={value} label={copyLabel} />
      </div>
    </div>
  );
}

/**
 * The "finish in Meta" step: where the callback URL and verify token go.
 * `verifyToken` is only known right after it was created or regenerated; the
 * API stores a hash, so it can never be shown again.
 */
export function MetaSetup({
  webhookUrl,
  verifyToken,
}: {
  webhookUrl: string;
  verifyToken?: string | null;
}) {
  const { t } = useTranslation("dashboard");

  return (
    <section
      aria-labelledby="meta-setup-title"
      className="flex flex-col gap-4 rounded-lg border p-4"
    >
      <div className="flex flex-col gap-1">
        <h3
          id="meta-setup-title"
          tabIndex={-1}
          className="font-semibold outline-none"
        >
          {t("channels.meta.title")}
        </h3>
        <p className="text-muted-foreground text-sm">
          {t("channels.meta.requires")}
        </p>
      </div>

      <ValueBlock
        label={t("channels.meta.webhookUrl")}
        value={webhookUrl}
        copyLabel={t("channels.meta.copyWebhookUrl")}
      />
      {isPublicHttpsUrl(webhookUrl) ? null : (
        <Alert variant="destructive">
          <Icons.TriangleAlert aria-hidden="true" />
          <AlertTitle>{t("channels.meta.notPublicTitle")}</AlertTitle>
          <AlertDescription>
            {t("channels.meta.notPublicBody")}
          </AlertDescription>
        </Alert>
      )}

      {verifyToken ? (
        <div className="flex flex-col gap-3">
          <ValueBlock
            label={t("channels.meta.verifyToken")}
            value={verifyToken}
            copyLabel={t("channels.meta.copyVerifyToken")}
          />
          <Alert variant="primary">
            <Icons.Info aria-hidden="true" />
            <AlertTitle>{t("channels.meta.onceTitle")}</AlertTitle>
            <AlertDescription>{t("channels.meta.onceBody")}</AlertDescription>
          </Alert>
        </div>
      ) : (
        <p className="text-muted-foreground text-sm">
          {t("channels.meta.tokenHidden")}
        </p>
      )}

      <ol className="flex list-decimal flex-col gap-2 ps-5 text-sm">
        {STEPS.map((step) => (
          <li key={step}>{t(`channels.meta.${step}`)}</li>
        ))}
      </ol>
      <p className="text-muted-foreground text-xs">
        {t("channels.meta.menuNote")}
      </p>
    </section>
  );
}
