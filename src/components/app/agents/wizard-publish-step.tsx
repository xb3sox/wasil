"use client";
// WizardPublishStep — extracted from agent-wizard.tsx (ISSUE-087 mechanical split).
import { pluralAr, useI18n } from "@/lib/i18n";
import { fmtNumber } from "@/lib/format";
import type { AgentPurpose, Tone } from "@/lib/types";

export function WizardPublishStep({
  agentName,
  purpose,
  knCount,
  tone,
}: {
  agentName: string;
  purpose: AgentPurpose;
  knCount: number;
  tone: Tone;
}) {
  const { t, lang } = useI18n();
  return (
    <div className="flex flex-col gap-4">
      <h3 className="text-sm font-semibold">{t("agents.pubTitle")}</h3>
      <div className="rounded-xl border">
        <div className="flex items-center justify-between gap-2 border-b px-3 py-2.5 text-sm">
          <span className="text-muted-foreground">{t("agents.pubName")}</span>
          <span className="truncate font-medium">{agentName.trim()}</span>
        </div>
        <div className="flex items-center justify-between gap-2 border-b px-3 py-2.5 text-sm">
          <span className="text-muted-foreground">{t("agents.pubPurpose")}</span>
          <span className="font-medium">{t(`agents.purpose${purpose}`)}</span>
        </div>
        <div className="flex items-center justify-between gap-2 border-b px-3 py-2.5 text-sm">
          <span className="text-muted-foreground">{t("agents.pubKnowledge")}</span>
          <span className="font-medium tabular-nums">{pluralAr(knCount, {
            one: t("agents.pubKnowledgeCount", { count: fmtNumber(knCount, lang) }),
            few: t("agents.pubKnowledgeCountFew", { count: fmtNumber(knCount, lang) }),
            many: t("agents.pubKnowledgeCount", { count: fmtNumber(knCount, lang) }),
          })}</span>
        </div>
        <div className="flex items-center justify-between gap-2 px-3 py-2.5 text-sm">
          <span className="text-muted-foreground">{t("agents.pubTone")}</span>
          <span className="font-medium">{t(`agents.tone${tone}`)}</span>
        </div>
      </div>
      <p className="text-xs text-muted-foreground">{t("agents.publishNote")}</p>
    </div>
  );
}
