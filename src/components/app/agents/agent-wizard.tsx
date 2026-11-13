"use client";
// AgentWizard — 6-step guided creation: business → purpose → knowledge → persona → preview → publish.
import * as React from "react";
import { useQueryClient } from "@tanstack/react-query";
import { api, errorMessage } from "@/lib/api";
import { useApp } from "@/lib/store";
import { pluralAr, useI18n } from "@/lib/i18n";
import { fmtNumber } from "@/lib/format";
import type { AgentDTO, AgentPurpose, ResponseLength, Tone } from "@/lib/types";
import { toast } from "sonner";
import { cn, isValidHttpUrl } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { PURPOSE_ICON, Spinner } from "@/components/shared/ui-bits";
import { Playground } from "@/components/app/agents/playground";
import { AGENT_TEMPLATES } from "@/lib/agent-templates";
import {
  Check, CircleAlert, Link as LinkIcon, MessageSquareQuote,
  Rocket, Sparkles, X,
} from "lucide-react";

interface PendingSource {
  key: string;
  kind: "TEXT" | "URL" | "FAQ";
  title: string;
  text?: string;
  url?: string;
  question?: string;
  answer?: string;
}

let pseq = 0;
const pnext = () => `ps-${Date.now().toString(36)}-${pseq++}`;

const STEPS = ["agents.stepBusiness", "agents.stepPurpose", "agents.stepKnowledge", "agents.stepPersona", "agents.stepPreview", "agents.stepPublish"] as const;

export function AgentWizard({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t, lang } = useI18n();
  const qc = useQueryClient();
  const activeOrg = useApp((s) => s.activeOrg);
  const navigate = useApp((s) => s.navigate);

  const [step, setStep] = React.useState(0);
  const [stepError, setStepError] = React.useState<string | null>(null);

  // Step 1 — business
  const [businessName, setBusinessName] = React.useState("");
  const [website, setWebsite] = React.useState("");
  const [description, setDescription] = React.useState("");
  // Selected Saudi business template (optional prefill; null = blank start)
  const [tplId, setTplId] = React.useState<string | null>(null);

  // Step 2 — purpose
  const [purpose, setPurpose] = React.useState<AgentPurpose>("SUPPORT");

  // Step 3 — knowledge
  const [pending, setPending] = React.useState<PendingSource[]>([]);
  const [knCount, setKnCount] = React.useState(0);

  // Step 4 — persona
  const [agentName, setAgentName] = React.useState("");
  const [tone, setTone] = React.useState<Tone>("PROFESSIONAL");
  const [greeting, setGreeting] = React.useState("");
  const [language, setLanguage] = React.useState<"ar" | "en">("ar");
  const [responseLength, setResponseLength] = React.useState<ResponseLength>("BALANCED");
  const nameTouched = React.useRef(false);

  // Step 5/6 — creation & publish
  const [created, setCreated] = React.useState<AgentDTO | null>(null);
  const [creating, setCreating] = React.useState(false);
  const [createError, setCreateError] = React.useState<string | null>(null);
  const [publishing, setPublishing] = React.useState(false);

  React.useEffect(() => {
    if (open) {
      setStep(0);
      setStepError(null);
      setBusinessName(activeOrg?.name ?? "");
      setWebsite("");
      setDescription("");
      setTplId(null);
      setPurpose("SUPPORT");
      setPending([]);
      setKnCount(0);
      setAgentName("");
      setTone("PROFESSIONAL");
      setGreeting("");
      setLanguage("ar");
      setResponseLength("BALANCED");
      setCreated(null);
      setCreating(false);
      setCreateError(null);
      setPublishing(false);
      nameTouched.current = false;
    }
  }, [open, activeOrg?.name]);

  const personaBody = React.useCallback(
    () => ({
      name: agentName.trim(),
      purpose,
      defaultLanguage: language,
      tone,
      responseLength,
      greeting: greeting.trim() || null,
      description: description.trim() || null,
      instructions: `${t("agents.instrPrefix")} ${description.trim()}`,
    }),
    [agentName, purpose, language, tone, responseLength, greeting, description, t],
  );

  const createSources = async (agent: AgentDTO) => {
    let done = 0;
    let okCount = 0;
    const progId = toast.loading(t("agents.creating"));
    for (const s of pending) {
      done += 1;
      toast.loading(t("agents.creatingSources", { done: fmtNumber(done, lang), total: fmtNumber(pending.length, lang) }), { id: progId });
      try {
        if (s.kind === "TEXT") await api.knowledge.addText({ title: s.title, text: s.text ?? "", agentId: agent.id, type: "TEXT" });
        else if (s.kind === "URL") await api.knowledge.addUrl({ url: s.url ?? "", agentId: agent.id });
        else if (s.kind === "FAQ") await api.knowledge.addFaq({ question: s.question ?? "", answer: s.answer ?? "", agentId: agent.id });
        okCount += 1; // only successful adds count toward the knowledge summary
      } catch (err) {
        toast.error(t("common.error"), { description: errorMessage(err) });
      }
    }
    toast.dismiss(progId);
    if (okCount > 0) setKnCount((c) => c + okCount);
    setPending([]);
    qc.invalidateQueries({ queryKey: ["knowledge", agent.id] });
    // The org-wide list (KnowledgeView + SourceManager's "all" filter) is keyed
    // ["knowledge","all"] — "org" was a key nothing reads, so those views kept
    // stale counts after wizard-created sources.
    qc.invalidateQueries({ queryKey: ["knowledge", "all"] });
  };

  /** Creates the DRAFT agent on first entry to the preview step (or syncs persona edits later). */
  const ensureCreated = async (): Promise<AgentDTO | null> => {
    setStepError(null);
    setCreateError(null);
    setCreating(true);
    try {
      if (created) {
        const a = await api.agents.update(created.id, personaBody());
        setCreated(a);
        qc.invalidateQueries({ queryKey: ["agents"] });
        if (pending.length > 0) await createSources(a);
        return a;
      }
      const a = await api.agents.create(personaBody());
      setCreated(a);
      qc.invalidateQueries({ queryKey: ["agents"] });
      await createSources(a);
      return a;
    } catch (err) {
      setCreateError(errorMessage(err));
      return null;
    } finally {
      setCreating(false);
    }
  };

  const next = async () => {
    setStepError(null);
    if (step === 0) {
      if (!businessName.trim()) {
        setStepError(t("agents.bizNameRequired"));
        return;
      }
      if (!description.trim()) {
        setStepError(t("agents.bizDescRequired"));
        return;
      }
      // The website field is REAL, not decoration: a valid site URL becomes a
      // pending knowledge source the user can review (and remove) in the
      // knowledge step — exactly what bizWebsiteHint promises. Auto-https
      // matches the knowledge step's own normalization.
      const siteRaw = website.trim();
      if (siteRaw) {
        const u = /^[a-zA-Z][a-zA-Z\d+.-]*:\/\//.test(siteRaw) ? siteRaw : `https://${siteRaw}`;
        if (isValidHttpUrl(u) && !pending.some((s) => s.kind === "URL" && s.url === u)) {
          addPending({ kind: "URL", title: u, url: u });
        }
      }
      setStep(1);
      return;
    }
    if (step === 2) {
      if (!nameTouched.current) setAgentName(t("agents.perNameDefault", { businessName: businessName.trim() }));
      setStep(3);
      return;
    }
    if (step === 3) {
      if (!agentName.trim()) {
        setAgentName(t("agents.perNameDefault", { businessName: businessName.trim() }));
      }
      // Always advance to the preview step — failures are shown there with a retry action.
      await ensureCreated();
      setStep(4);
      return;
    }
    if (step < 5) setStep(step + 1);
  };

  const back = () => {
    setStepError(null);
    if (step > 0) setStep(step - 1);
  };

  const finish = () => {
    qc.invalidateQueries({ queryKey: ["agents"] });
    onClose();
    if (created) navigate("agent-detail", { agentId: created.id });
  };

  const publish = async () => {
    if (!created) return;
    setPublishing(true);
    try {
      await api.agents.publish(created.id);
      toast.success(t("agents.published"), { description: t("agents.publishedDesc") });
      qc.invalidateQueries({ queryKey: ["agents"] });
      qc.invalidateQueries({ queryKey: ["agent", created.id] });
      onClose();
      navigate("agent-detail", { agentId: created.id });
    } catch (err) {
      toast.error(t("agents.publishInvalid"), { description: errorMessage(err) });
    } finally {
      setPublishing(false);
    }
  };

  const addPending = (s: Omit<PendingSource, "key">) => setPending((p) => [...p, { ...s, key: pnext() }]);

  // Saudi business templates: one tap fills the business description (which
  // becomes the agent's instructions), the greeting, and a purpose that fits
  // the trade — with the Saudi tone. All fields stay editable afterward.
  const applyTemplate = React.useCallback(
    (id: string) => {
      const tpl = AGENT_TEMPLATES.find((x) => x.id === id);
      if (!tpl) return;
      setTplId(id);
      setDescription(tpl.description[lang]);
      setGreeting(tpl.greeting[lang]);
      setPurpose(tpl.purpose);
      setTone("SAUDI");
    },
    [lang],
  );

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t("agents.wizardTitle")}</DialogTitle>
          <DialogDescription className="sr-only">{t("agents.wizardTitle")}</DialogDescription>
        </DialogHeader>

        {/* Step indicator */}
        <ol className="flex flex-wrap items-center gap-1.5 py-1" aria-label={t("agents.wizardTitle")}>
          {STEPS.map((key, i) => {
            const label = t(key);
            const active = i === step;
            const done = i < step;
            return (
              <li key={key} className="flex items-center gap-1.5">
                <span
                  aria-current={active ? "step" : undefined}
                  className={cn(
                    "flex items-center gap-1.5 rounded-full px-2 py-1 text-2xs font-medium",
                    active ? "bg-primary text-primary-foreground" : done ? "bg-primary/10 text-primary" : "text-muted-foreground",
                  )}
                >
                  <span
                    className={cn(
                      "flex size-4.5 items-center justify-center rounded-full border text-3xs leading-none",
                      active ? "border-primary-foreground/40" : done ? "border-primary/40" : "border-border",
                    )}
                  >
                    {done ? <Check className="size-2.5" aria-hidden /> : i + 1}
                  </span>
                  <span className="hidden sm:inline">{label}</span>
                </span>
                {i < STEPS.length - 1 ? <span className="hidden h-px w-3 bg-border sm:block" aria-hidden /> : null}
              </li>
            );
          })}
        </ol>

        {/* Step body */}
        <div className="scroll-slim max-h-[55vh] min-h-72 overflow-y-auto pe-1">
          {step === 0 ? (
            <div className="flex flex-col gap-4">
              <div>
                <h3 className="text-sm font-semibold">{t("agents.bizTitle")}</h3>
                <p className="mt-0.5 text-xs text-muted-foreground">{t("agents.bizSub")}</p>
              </div>
              {/* Saudi business templates — quick realistic prefills. */}
              <div className="flex flex-col gap-1.5">
                <span className="text-sm font-medium">{t("agents.templatesLabel")}</span>
                <div className="flex flex-wrap gap-2" role="group" aria-label={t("agents.templatesLabel")}>
                  {AGENT_TEMPLATES.map((tpl) => {
                    const selected = tplId === tpl.id;
                    return (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() => applyTemplate(tpl.id)}
                        aria-pressed={selected}
                        className={cn(
                          "flex min-h-9 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
                          selected
                            ? "border-primary/40 bg-primary/10 text-primary"
                            : "bg-background text-muted-foreground hover:bg-accent/50 hover:text-foreground",
                        )}
                      >
                        {selected ? (
                          <Check className="size-3.5" aria-hidden />
                        ) : (
                          <tpl.icon className="size-3.5" aria-hidden />
                        )}
                        {tpl.tagline[lang]}
                      </button>
                    );
                  })}
                </div>
                <p className="text-xs text-muted-foreground">{t("agents.templatesHint")}</p>
              </div>
              {/* shadcn Field grammar (ISSUE-076/D24): Field/FieldLabel own the
                  label-control-hint stack. Step-level errors stay in the shared
                  banner below the body (no per-field error model in the wizard
                  step-validate flow), so aria-describedby wiring is verbatim. */}
              <Field>
                <FieldLabel htmlFor="wz-biz-name">{t("agents.bizName")}</FieldLabel>
                <Input
                  id="wz-biz-name"
                  value={businessName}
                  onChange={(e) => setBusinessName(e.target.value)}
                  placeholder={t("agents.bizNamePh")}
                  aria-describedby={stepError ? "wz-step-error" : undefined}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="wz-biz-site">{t("agents.bizWebsite")}</FieldLabel>
                <Input id="wz-biz-site" dir="ltr" value={website} onChange={(e) => setWebsite(e.target.value)} placeholder={t("agents.bizWebsitePh")} />
                <FieldDescription className="text-xs">{t("agents.bizWebsiteHint")}</FieldDescription>
              </Field>
              <Field>
                <FieldLabel htmlFor="wz-biz-desc">
                  {t("agents.bizDesc")} <span className="text-destructive">*</span>
                </FieldLabel>
                <Textarea
                  id="wz-biz-desc"
                  rows={4}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder={t("agents.bizDescPh")}
                  className="scroll-slim"
                  aria-describedby={stepError ? "wz-step-error" : undefined}
                />
              </Field>
            </div>
          ) : null}

          {step === 1 ? (
            <div className="flex flex-col gap-4">
              <div>
                <h3 className="text-sm font-semibold">{t("agents.purposeTitle")}</h3>
                <p className="mt-0.5 text-xs text-muted-foreground">{t("agents.purposeSub")}</p>
              </div>
              {/* Real RadioGroup (not role="radiogroup" buttons): arrow-key
                  navigation between purpose cards comes free from Radix, and
                  the card pattern matches the persona selectors in step 4. */}
              <RadioGroup
                value={purpose}
                onValueChange={(v) => setPurpose(v as AgentPurpose)}
                aria-label={t("agents.purposeTitle")}
                className="grid grid-cols-1 gap-2.5 sm:grid-cols-2"
              >
                {(["SUPPORT", "SALES", "APPOINTMENTS", "GENERAL"] as AgentPurpose[]).map((p) => {
                  const Icon = PURPOSE_ICON[p];
                  const selected = purpose === p;
                  return (
                    <Label
                      key={p}
                      htmlFor={`wz-purpose-${p}`}
                      className={cn(
                        "flex cursor-pointer flex-col items-start gap-1.5 rounded-xl border p-3 text-start transition",
                        selected ? "border-primary bg-primary/5 ring-1 ring-primary" : "hover:border-primary/40",
                      )}
                    >
                      <span className="flex w-full items-center justify-between">
                        <span className={cn("flex size-8 items-center justify-center rounded-lg", selected ? "bg-primary text-primary-foreground" : "bg-primary/10 text-primary")}>
                          <Icon className="size-4" aria-hidden />
                        </span>
                        <RadioGroupItem id={`wz-purpose-${p}`} value={p} />
                      </span>
                      <span className="text-sm font-semibold">{t(`agents.purpose${p}`)}</span>
                      <span className="text-xs leading-relaxed text-muted-foreground">{t(`agents.purpose${p}Desc`)}</span>
                    </Label>
                  );
                })}
              </RadioGroup>
            </div>
          ) : null}

          {step === 2 ? <KnowledgeStep pending={pending} onAdd={addPending} onRemove={(key) => setPending((p) => p.filter((x) => x.key !== key))} /> : null}

          {step === 3 ? (
            <div className="flex flex-col gap-4">
              <h3 className="text-sm font-semibold">{t("agents.perTitle")}</h3>
              <Field>
                <FieldLabel htmlFor="wz-agent-name">{t("agents.perName")}</FieldLabel>
                <Input
                  id="wz-agent-name"
                  value={agentName}
                  onChange={(e) => {
                    nameTouched.current = true;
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
                        language === l ? "border-primary bg-primary/5" : "hover:border-primary/40",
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
                        responseLength === rl ? "border-primary bg-primary/5" : "hover:border-primary/40",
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
          ) : null}

          {step === 4 ? (
            <div className="flex flex-col gap-3">
              <div>
                <h3 className="text-sm font-semibold">{t("agents.crTitle")}</h3>
                <p className="mt-0.5 text-xs text-muted-foreground">{t("agents.crSub")}</p>
              </div>
              {creating ? (
                // Action-pending state (not a route load): spinner + label in a
                // status region so SR users hear the transition (DS-11).
                <div role="status" className="flex flex-col items-center justify-center gap-3 py-14 text-center">
                  <Spinner className="size-8 text-primary" />
                  <p className="text-sm text-muted-foreground">{t("agents.creating")}</p>
                </div>
              ) : createError ? (
                <Alert variant="destructive" role="alert" className="flex flex-col items-center justify-center gap-2 py-6 text-center [&>svg]:size-6 [&>svg]:translate-y-0">
                  <CircleAlert className="size-6" aria-hidden />
                  <AlertTitle>{t("agents.createFailed")}</AlertTitle>
                  <AlertDescription className="text-xs">{createError}</AlertDescription>
                  <Button size="sm" variant="outline" className="mt-1" onClick={() => { void ensureCreated(); }}>
                    {t("common.retry")}
                  </Button>
                </Alert>
              ) : created ? (
                <Playground agentId={created.id} agentName={agentName.trim()} greeting={greeting.trim()} compact />
              ) : null}
            </div>
          ) : null}

          {step === 5 ? (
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
          ) : null}
        </div>

        {stepError ? (
          <Alert variant="destructive" id="wz-step-error" role="alert" aria-live="assertive">
            <CircleAlert aria-hidden />
            <AlertDescription>{stepError}</AlertDescription>
          </Alert>
        ) : null}

        {/* Footer */}
        <div className="flex items-center justify-between gap-2 border-t pt-3">
          <div>
            {step < 4 && !created ? (
              <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={onClose}>
                {t("agents.wizardSkip")}
              </Button>
            ) : null}
          </div>
          <div className="flex items-center gap-2">
            {step > 0 ? (
              <Button variant="outline" onClick={back} disabled={creating || publishing}>
                {t("common.previous")}
              </Button>
            ) : null}
            {step < 4 ? (
              <Button onClick={() => { void next(); }} disabled={creating}>
                {creating ? <Spinner /> : null}
                {t("common.next")}
              </Button>
            ) : null}
            {step === 4 ? (
              // No `created` = creation failed — Finish would silently discard
              // the whole draft; the retry card is the only way forward.
              <Button onClick={finish} disabled={creating || !!createError}>
                {t("common.finish")}
              </Button>
            ) : null}
            {step === 5 ? (
              <>
                <Button variant="outline" onClick={finish} disabled={publishing}>
                  {t("common.finish")}
                </Button>
                <Button onClick={() => { void publish(); }} disabled={publishing || !created || creating}>
                  {publishing ? <Spinner /> : <Rocket className="size-4" aria-hidden />}
                  {t("agents.publish")}
                </Button>
              </>
            ) : null}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Step 3 — quick-add knowledge tabs (text / url / faq) + pending list. */
function KnowledgeStep({
  pending,
  onAdd,
  onRemove,
}: {
  pending: PendingSource[];
  onAdd: (s: Omit<PendingSource, "key">) => void;
  onRemove: (key: string) => void;
}) {
  const { t, lang } = useI18n();
  const [tab, setTab] = React.useState("text");
  const [title, setTitle] = React.useState("");
  const [text, setText] = React.useState("");
  const [url, setUrl] = React.useState("");
  const [question, setQuestion] = React.useState("");
  const [answer, setAnswer] = React.useState("");
  const [err, setErr] = React.useState<string | null>(null);

  const add = () => {
    setErr(null);
    if (tab === "text") {
      if (!title.trim() || !text.trim()) {
        setErr(t("agents.knTextRequired"));
        return;
      }
      onAdd({ kind: "TEXT", title: title.trim(), text: text.trim() });
      setTitle("");
      setText("");
      return;
    }
    if (tab === "url") {
      const raw = url.trim();
      // Auto-prepend https:// for protocol-less input ("example.com") — the
      // server requires an absolute URL, so the old loose check only moved
      // the failure to a late server error.
      const u = /^[a-zA-Z][a-zA-Z\d+.-]*:\/\//.test(raw) ? raw : `https://${raw}`;
      if (!isValidHttpUrl(u)) {
        setErr(t("agents.knUrlRequired"));
        return;
      }
      onAdd({ kind: "URL", title: u, url: u });
      setUrl("");
      return;
    }
    if (!question.trim() || !answer.trim()) {
      setErr(t("agents.knFaqRequired"));
      return;
    }
    onAdd({ kind: "FAQ", title: question.trim(), question: question.trim(), answer: answer.trim() });
    setQuestion("");
    setAnswer("");
  };

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h3 className="text-sm font-semibold">{t("agents.knTitle")}</h3>
        <p className="mt-0.5 text-xs text-muted-foreground">{t("agents.knNote")}</p>
      </div>

      <Tabs value={tab} onValueChange={(v) => { setTab(v); setErr(null); }}>
        <TabsList className="w-full">
          <TabsTrigger value="text" className="flex-1">{t("agents.knTabText")}</TabsTrigger>
          <TabsTrigger value="url" className="flex-1">{t("agents.knTabUrl")}</TabsTrigger>
          <TabsTrigger value="faq" className="flex-1">{t("agents.knTabFaq")}</TabsTrigger>
        </TabsList>

        <TabsContent value="text" className="pt-3">
          {/* Form so Enter adds the source — the plain button ignored it.
              Field grammar (ISSUE-076/D24); the tab-level `err` stays a
              form-level role=alert paragraph below the Tabs — the knowledge
              step has no per-field error state. */}
          <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); add(); }}>
            <Field>
              <FieldLabel htmlFor="wz-kn-title">{t("agents.knTextTitle")}</FieldLabel>
              <Input id="wz-kn-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t("agents.knTextTitlePh")} aria-describedby={err ? "wz-kn-error" : undefined} />
            </Field>
            <Field>
              <FieldLabel htmlFor="wz-kn-text">{t("agents.knTextContent")}</FieldLabel>
              <Textarea id="wz-kn-text" rows={5} value={text} onChange={(e) => setText(e.target.value)} placeholder={t("agents.knTextContentPh")} className="scroll-slim" aria-describedby={err ? "wz-kn-error" : undefined} />
            </Field>
            <Button type="submit" size="sm" variant="secondary">
              {t("common.add")}
            </Button>
          </form>
        </TabsContent>

        <TabsContent value="url" className="pt-3">
          <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); add(); }}>
            <Field>
              <FieldLabel htmlFor="wz-kn-url">{t("agents.knUrlLabel")}</FieldLabel>
              <Input id="wz-kn-url" dir="ltr" value={url} onChange={(e) => setUrl(e.target.value)} placeholder={t("agents.knUrlPh")} aria-describedby={err ? "wz-kn-error" : undefined} />
            </Field>
            <Button type="submit" size="sm" variant="secondary">
              {t("common.add")}
            </Button>
          </form>
        </TabsContent>

        <TabsContent value="faq" className="pt-3">
          <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); add(); }}>
            <Field>
              <FieldLabel htmlFor="wz-kn-q">{t("agents.knFaqQ")}</FieldLabel>
              <Input id="wz-kn-q" value={question} onChange={(e) => setQuestion(e.target.value)} placeholder={t("agents.knFaqQPh")} aria-describedby={err ? "wz-kn-error" : undefined} />
            </Field>
            <Field>
              <FieldLabel htmlFor="wz-kn-a">{t("agents.knFaqA")}</FieldLabel>
              <Textarea id="wz-kn-a" rows={3} value={answer} onChange={(e) => setAnswer(e.target.value)} placeholder={t("agents.knFaqAPh")} className="scroll-slim" aria-describedby={err ? "wz-kn-error" : undefined} />
            </Field>
            <Button type="submit" size="sm" variant="secondary">
              {t("common.add")}
            </Button>
          </form>
        </TabsContent>
      </Tabs>

      {err ? (
        <p id="wz-kn-error" role="alert" className="text-xs text-destructive">
          {err}
        </p>
      ) : null}

      <div>
        <div className="mb-1.5 text-xs font-semibold text-muted-foreground tabular-nums">{t("agents.knPending", { count: fmtNumber(pending.length, lang) })}</div>
        {pending.length === 0 ? (
          <p className="rounded-lg border border-dashed px-3 py-3 text-xs text-muted-foreground">{t("agents.knPendingEmpty")}</p>
        ) : (
          <ul className="scroll-slim flex max-h-40 flex-col gap-1.5 overflow-y-auto pe-1">
            {pending.map((s) => (
              <li key={s.key} className="flex items-center gap-2 rounded-lg border bg-muted/30 px-2.5 py-1.5">
                <span className="text-primary" aria-hidden>
                  {s.kind === "URL" ? <LinkIcon className="size-3.5" /> : s.kind === "FAQ" ? <MessageSquareQuote className="size-3.5" /> : <Sparkles className="size-3.5" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-xs font-medium">{s.title}</span>
                  <span className="text-3xs text-muted-foreground">{t(`agents.type${s.kind}`)}</span>
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-11 text-muted-foreground hover:text-destructive sm:size-9"
                  onClick={() => onRemove(s.key)}
                  aria-label={t("common.remove")}
                >
                  <X className="size-3.5" aria-hidden />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
