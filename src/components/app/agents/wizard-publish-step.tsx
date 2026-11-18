"use client";
// WizardPublishStep — extracted from agent-wizard.tsx (ISSUE-087 mechanical split).
// Summary rebuilt on the Item kit; purpose/tone rendered with the shared
// PURPOSE_ICON chip; a knowledge-count warning and a copyable public link row.
import * as React from "react";
import { pluralAr, useI18n } from "@/lib/i18n";
import { fmtNumber } from "@/lib/format";
import type { AgentPurpose, Tone } from "@/lib/types";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Item, ItemActions, ItemContent, ItemGroup, ItemTitle } from "@/components/ui/item";
import { IconChip, PURPOSE_ICON } from "@/components/shared/ui-bits";
import { CircleAlert, Copy, MessageCircle } from "lucide-react";

export function WizardPublishStep({
  agentName,
  purpose,
  knCount,
  tone,
  publicId,
  onConnectWhatsApp,
}: {
  agentName: string;
  purpose: AgentPurpose;
  knCount: number;
  tone: Tone;
  /** publicId of the created (DRAFT) agent — null when creation failed. */
  publicId: string | null;
  /** Optional post-publish path (ISSUE-107 P2-7): closes the wizard and opens
   *  the channels view. */
  onConnectWhatsApp: () => void;
}) {
  const { t, lang } = useI18n();
  const PurposeIcon = PURPOSE_ICON[purpose];

  const copyPublicLink = async () => {
    if (!publicId) return;
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/chat/${publicId}`);
      toast.success(t("agents.linkCopied"));
    } catch {
      toast.error(t("common.error"), { description: t("agents.clipboardFail") });
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <h3 className="text-sm font-semibold">{t("agents.pubTitle")}</h3>

      {knCount === 0 ? (
        <Alert variant="destructive">
          <CircleAlert aria-hidden />
          <AlertTitle>{t("agents.wizNoSourcesTitle")}</AlertTitle>
          <AlertDescription className="text-xs leading-relaxed">{t("agents.wizNoSourcesBody")}</AlertDescription>
        </Alert>
      ) : null}

      <ItemGroup className="gap-2">
        <Item variant="outline" size="sm">
          <ItemContent>
            <ItemTitle className="text-xs font-medium text-muted-foreground">{t("agents.pubName")}</ItemTitle>
          </ItemContent>
          <ItemActions>
            <span className="min-w-0 truncate text-sm font-medium" dir="auto">{agentName.trim()}</span>
          </ItemActions>
        </Item>
        <Item variant="outline" size="sm">
          <ItemContent>
            <ItemTitle className="text-xs font-medium text-muted-foreground">{t("agents.pubPurpose")}</ItemTitle>
          </ItemContent>
          <ItemActions>
            {PurposeIcon ? <IconChip icon={PurposeIcon} size="sm" className="size-6 rounded-md [&_svg]:size-3.5" /> : null}
            <Badge variant="secondary">{t(`agents.purpose${purpose}`)}</Badge>
          </ItemActions>
        </Item>
        <Item variant="outline" size="sm">
          <ItemContent>
            <ItemTitle className="text-xs font-medium text-muted-foreground">{t("agents.pubKnowledge")}</ItemTitle>
          </ItemContent>
          <ItemActions>
            <Badge variant={knCount === 0 ? "warning" : "secondary"} className="tabular-nums">
              {pluralAr(knCount, {
                one: t("agents.pubKnowledgeCount", { count: fmtNumber(knCount, lang) }),
                few: t("agents.pubKnowledgeCountFew", { count: fmtNumber(knCount, lang) }),
                many: t("agents.pubKnowledgeCount", { count: fmtNumber(knCount, lang) }),
              })}
            </Badge>
          </ItemActions>
        </Item>
        <Item variant="outline" size="sm">
          <ItemContent>
            <ItemTitle className="text-xs font-medium text-muted-foreground">{t("agents.pubTone")}</ItemTitle>
          </ItemContent>
          <ItemActions>
            <Badge variant="secondary">{t(`agents.tone${tone}`)}</Badge>
          </ItemActions>
        </Item>
        {publicId ? (
          <Item variant="outline" size="sm">
            <ItemContent className="min-w-0">
              <ItemTitle className="text-xs font-medium text-muted-foreground">{t("agents.sharePage")}</ItemTitle>
              <code dir="ltr" className="block truncate font-mono text-2xs text-muted-foreground">
                /chat/{publicId}
              </code>
            </ItemContent>
            <ItemActions>
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="size-11 sm:size-7"
                onClick={() => void copyPublicLink()}
                aria-label={t("agents.copyLink")}
                title={t("agents.copyLink")}
              >
                <Copy className="size-3.5" aria-hidden />
              </Button>
            </ItemActions>
          </Item>
        ) : null}
      </ItemGroup>

      <p className="text-xs text-muted-foreground">{t("agents.publishNote")}</p>

      {/* Optional next step (ISSUE-107 P2-7) — the guided WhatsApp linking
          lives in Channels; the sandbox state is disclosed there. */}
      <Button type="button" variant="outline" size="sm" className="w-full sm:w-auto" onClick={onConnectWhatsApp}>
        <MessageCircle className="size-4" aria-hidden />
        {t("agents.pubConnectWa")}
      </Button>
    </div>
  );
}
