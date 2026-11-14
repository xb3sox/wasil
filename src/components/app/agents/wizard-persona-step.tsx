"use client";
// WizardPersonaStep — extracted from agent-wizard.tsx (ISSUE-087 mechanical split).
import * as React from "react";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import type { ResponseLength, Tone } from "@/lib/types";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";

export function WizardPersonaStep({
  agentName,
  setAgentName,
  nameTouchedRef,
  tone,
  setTone,
  greeting,
  setGreeting,
  language,
  setLanguage,
  responseLength,
  setResponseLength,
}: {
  agentName: string;
  setAgentName: (v: string) => void;
  nameTouchedRef: React.RefObject<boolean>;
  tone: Tone;
  setTone: (v: Tone) => void;
  greeting: string;
  setGreeting: (v: string) => void;
  language: "ar" | "en";
  setLanguage: (v: "ar" | "en") => void;
  responseLength: ResponseLength;
  setResponseLength: (v: ResponseLength) => void;
}) {
  const { t } = useI18n();
  return (
    <div className="flex flex-col gap-4">
      <h3 className="text-sm font-semibold">{t("agents.perTitle")}</h3>
      <Field>
        <FieldLabel htmlFor="wz-agent-name">{t("agents.perName")}</FieldLabel>
        <Input
          id="wz-agent-name"
          value={agentName}
          onChange={(e) => {
            nameTouchedRef.current = true;
            setAgentName(e.target.value);
          }}
        />
      </Field>
      <Field>
        <FieldLabel htmlFor="wz-tone">{t("agents.perTone")}</FieldLabel>
        <Select value={tone} onValueChange={(v) => setTone(v as Tone)}>
          {/* id pairs with the FieldLabel htmlFor — the previous
              trigger was associated only via aria-label. */}
          <SelectTrigger id="wz-tone" aria-label={t("agents.perTone")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="PROFESSIONAL">{t("agents.tonePROFESSIONAL")}</SelectItem>
            <SelectItem value="FRIENDLY">{t("agents.toneFRIENDLY")}</SelectItem>
            <SelectItem value="CONCISE">{t("agents.toneCONCISE")}</SelectItem>
            <SelectItem value="SAUDI">{t("agents.toneSAUDI")}</SelectItem>
          </SelectContent>
        </Select>
      </Field>
      <Field>
        <FieldLabel htmlFor="wz-greeting">{t("agents.perGreeting")}</FieldLabel>
        <Textarea id="wz-greeting" rows={2} value={greeting} onChange={(e) => setGreeting(e.target.value)} placeholder={t("agents.perGreetingPh")} className="scroll-slim" />
        <FieldDescription className="text-xs">{t("agents.perGreetingHint")}</FieldDescription>
      </Field>
      <Field>
        <FieldLabel>{t("agents.perLanguage")}</FieldLabel>
        {/* Group label is programmatically exposed on the RadioGroup —
            the FieldLabel above is visual-only (group, not a control). */}
        <RadioGroup value={language} onValueChange={(v) => setLanguage(v as "ar" | "en")} aria-label={t("agents.perLanguage")} className="grid grid-cols-2 gap-2">
          {(["ar", "en"] as const).map((l) => (
            <Label
              key={l}
              htmlFor={`wz-lang-${l}`}
              className={cn(
                "flex cursor-pointer items-center gap-2 rounded-xl border p-3 text-sm font-medium transition",
                language === l ? "border-primary bg-primary/5 ring-1 ring-primary" : "hover:border-primary/40",
              )}
            >
              <RadioGroupItem id={`wz-lang-${l}`} value={l} />
              {t(l === "ar" ? "agents.langAr" : "agents.langEn")}
            </Label>
          ))}
        </RadioGroup>
      </Field>
      <Field>
        <FieldLabel>{t("agents.perLength")}</FieldLabel>
        <RadioGroup value={responseLength} onValueChange={(v) => setResponseLength(v as ResponseLength)} aria-label={t("agents.perLength")} className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          {(["CONCISE", "BALANCED", "DETAILED"] as ResponseLength[]).map((rl) => (
            <Label
              key={rl}
              htmlFor={`wz-rl-${rl}`}
              className={cn(
                "flex cursor-pointer flex-col items-start gap-1 rounded-xl border p-3 transition",
                responseLength === rl ? "border-primary bg-primary/5 ring-1 ring-primary" : "hover:border-primary/40",
              )}
            >
              <span className="flex items-center gap-2 text-sm font-medium">
                <RadioGroupItem id={`wz-rl-${rl}`} value={rl} />
                {t(`agents.rl${rl}`)}
              </span>
              <span className="ps-6 text-xs text-muted-foreground">{t(`agents.rl${rl}Hint`)}</span>
            </Label>
          ))}
        </RadioGroup>
      </Field>
    </div>
  );
}
