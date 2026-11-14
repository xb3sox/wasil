"use client";
import * as React from "react";
import { useMutation } from "@tanstack/react-query";
import { api, errorMessage } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { fmtNumber } from "@/lib/format";
import type { AgentDTO, ResponseLength, Tone } from "@/lib/types";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Field, FieldDescription, FieldLabel, FieldGroup } from "@/components/ui/field";
import { Label } from "@/components/ui/label";
import { SectionCard, Spinner } from "@/components/shared/ui-bits";

/* ───────────────────────── Instructions tab ───────────────────────── */

/** Server-side cap mirrored here for the live counter. */
const INSTRUCTIONS_MAX = 8000;

/** Last-saved snapshot of the instructions draft — the dirty flag compares against it. */
type InsBaseline = {
  instructions: string;
  escalationRules: string;
  tone: Tone;
  responseLength: ResponseLength;
  greeting: string;
  language: "ar" | "en";
};

function insBaselineOf(a: AgentDTO): InsBaseline {
  return {
    instructions: a.instructions ?? "",
    escalationRules: a.escalationRules ?? "",
    tone: a.tone,
    responseLength: a.responseLength,
    greeting: a.greeting ?? "",
    language: a.defaultLanguage === "en" ? "en" : "ar",
  };
}

export function InstructionsTab({ agent, canManage, invalidate, onDirtyChange }: { agent: AgentDTO; canManage: boolean; invalidate: () => void; onDirtyChange?: (dirty: boolean) => void }) {
  const { t, lang } = useI18n();

  const [instructions, setInstructions] = React.useState(agent.instructions ?? "");
  const [escalationRules, setEscalationRules] = React.useState(agent.escalationRules ?? "");
  const [tone, setTone] = React.useState<Tone>(agent.tone);
  const [responseLength, setResponseLength] = React.useState<ResponseLength>(agent.responseLength);
  const [greeting, setGreeting] = React.useState(agent.greeting ?? "");
  const [language, setLanguage] = React.useState<"ar" | "en">(agent.defaultLanguage === "en" ? "en" : "ar");
  const [baseline, setBaseline] = React.useState<InsBaseline>(() => insBaselineOf(agent));

  // Reseed ONLY when the agent id changes. Re-seeding on agent.updatedAt
  // (previously) wiped unsaved edits whenever any header action (publish/
  // pause/duplicate) refetched the agent mid-edit.
  const seededIdRef = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (seededIdRef.current === agent.id) return;
    seededIdRef.current = agent.id;
    const b = insBaselineOf(agent);
    setBaseline(b);
    setInstructions(b.instructions);
    setEscalationRules(b.escalationRules);
    setTone(b.tone);
    setResponseLength(b.responseLength);
    setGreeting(b.greeting);
    setLanguage(b.language);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- field-scoped by design: `agent` gets a new object identity on every background refetch; depending on it wholesale would clobber in-progress draft edits; re-sync only on field change
  }, [agent.id, agent.instructions, agent.escalationRules, agent.tone, agent.responseLength, agent.greeting, agent.defaultLanguage]);

  const saveMut = useMutation({
    mutationFn: () =>
      api.agents.update(agent.id, {
        instructions: instructions.trim() || null,
        escalationRules: escalationRules.trim() || null,
        tone,
        responseLength,
        greeting: greeting.trim() || null,
        defaultLanguage: language,
      }),
    onSuccess: () => {
      toast.success(t("agents.savedToast"));
      invalidate();
    },
    onError: (err) => {
      // Failed save restores the agent baseline so the form stays dirty
      // (unsaved edits must not be silently discarded).
      setBaseline(insBaselineOf(agent));
      toast.error(t("common.error"), { description: errorMessage(err) });
    },
  });

  // Dirty = draft differs from the last saved snapshot; reported up so the
  // parent can demand confirmation before a tab switch unmounts the form.
  const dirty =
    instructions !== baseline.instructions ||
    escalationRules !== baseline.escalationRules ||
    tone !== baseline.tone ||
    responseLength !== baseline.responseLength ||
    greeting !== baseline.greeting ||
    language !== baseline.language;

  React.useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);

  const save = () => {
    setBaseline({ instructions, escalationRules, tone, responseLength, greeting, language });
    saveMut.mutate();
  };

  return (
    <SectionCard title={t("agents.insTitle")} subtitle={t("agents.insSub")}>
      <fieldset disabled={!canManage} className="disabled:opacity-70">
        <FieldGroup className="gap-4">
          <Field>
            <FieldLabel htmlFor="ag-instructions">{t("agents.insInstructions")}</FieldLabel>
            <Textarea id="ag-instructions" rows={6} value={instructions} onChange={(e) => setInstructions(e.target.value)} placeholder={t("agents.insInstructionsHint")} className="scroll-slim" />
            {/* Live char counter + hint — tabular digits keep the row steady. */}
            <div className="flex items-center justify-between gap-3">
              <FieldDescription className="text-xs">{t("agents.insInstructionsHint")}</FieldDescription>
              <span aria-live="polite" className="shrink-0 text-2xs tabular-nums text-muted-foreground">
                {fmtNumber(instructions.length, lang)} / {fmtNumber(INSTRUCTIONS_MAX, lang)}
              </span>
            </div>
          </Field>
          <Field>
            <FieldLabel htmlFor="ag-escalation">{t("agents.insEscalation")}</FieldLabel>
            <Textarea id="ag-escalation" rows={3} value={escalationRules} onChange={(e) => setEscalationRules(e.target.value)} placeholder={t("agents.insEscalationHint")} className="scroll-slim" />
            <FieldDescription className="text-xs">{t("agents.insEscalationHint")}</FieldDescription>
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field>
              <FieldLabel htmlFor="ins-tone">{t("agents.insTone")}</FieldLabel>
              <Select value={tone} onValueChange={(v) => setTone(v as Tone)}>
                {/* id pairs with the FieldLabel htmlFor */}
                <SelectTrigger id="ins-tone">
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
              <FieldLabel>{t("agents.insLength")}</FieldLabel>
              {/* Group labels are programmatically exposed on the RadioGroups —
                  the FieldLabels above are visual-only (groups, not controls). */}
              <RadioGroup value={responseLength} onValueChange={(v) => setResponseLength(v as ResponseLength)} aria-label={t("agents.insLength")} className="flex flex-wrap gap-2">
                {(["CONCISE", "BALANCED", "DETAILED"] as ResponseLength[]).map((rl) => (
                  <Label
                    key={rl}
                    htmlFor={`ins-rl-${rl}`}
                    className={cn("flex cursor-pointer items-center gap-2 rounded-xl border p-3 text-sm font-medium transition", responseLength === rl ? "border-primary bg-primary/5 ring-1 ring-primary" : "hover:border-primary/40")}
                  >
                    <RadioGroupItem id={`ins-rl-${rl}`} value={rl} />
                    {t(`agents.rl${rl}`)}
                  </Label>
                ))}
              </RadioGroup>
            </Field>
          </div>
          <Field>
            <FieldLabel htmlFor="ag-greeting">{t("agents.insGreeting")}</FieldLabel>
            <Textarea id="ag-greeting" rows={2} value={greeting} onChange={(e) => setGreeting(e.target.value)} placeholder={t("agents.perGreetingPh")} className="scroll-slim" />
          </Field>
          <Field>
            <FieldLabel>{t("agents.insLanguage")}</FieldLabel>
            <RadioGroup value={language} onValueChange={(v) => setLanguage(v as "ar" | "en")} aria-label={t("agents.insLanguage")} className="flex flex-wrap gap-2">
              {(["ar", "en"] as const).map((l) => (
                <Label
                  key={l}
                  htmlFor={`ins-lang-${l}`}
                  className={cn("flex cursor-pointer items-center gap-2 rounded-xl border p-3 text-sm font-medium transition", language === l ? "border-primary bg-primary/5 ring-1 ring-primary" : "hover:border-primary/40")}
                >
                  <RadioGroupItem id={`ins-lang-${l}`} value={l} />
                  {t(l === "ar" ? "agents.langAr" : "agents.langEn")}
                </Label>
              ))}
            </RadioGroup>
          </Field>
          <div className="flex items-center gap-2">
            <Button onClick={save} disabled={!canManage || saveMut.isPending}>
              {saveMut.isPending ? <Spinner /> : null}
              {t("common.save")}
            </Button>
            {!canManage ? <span className="text-xs text-muted-foreground">{t("agents.noPermission")}</span> : null}
          </div>
        </FieldGroup>
      </fieldset>
    </SectionCard>
  );
}
