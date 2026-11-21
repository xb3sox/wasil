"use client";
// AgentWizard — 6-step guided creation: business → purpose → knowledge → persona → preview → publish.
// ISSUE-087 mechanical split: the step indicator + step bodies moved to sibling
// wizard-* modules (presentational, state threaded via props) — this file keeps
// the state, navigation, creation/publish flow and dialog shell.
import * as React from "react";
import { useQueryClient } from "@tanstack/react-query";
import { api, errorMessage } from "@/lib/api";
import { useApp } from "@/lib/store";
import { useI18n } from "@/lib/i18n";
import { fmtNumber } from "@/lib/format";
import type { AgentDTO, AgentPurpose, ResponseLength, Tone } from "@/lib/types";
import { toast } from "sonner";
import { isValidHttpUrl } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { destructiveDialogAction, Spinner } from "@/components/shared/ui-bits";
import { AGENT_TEMPLATES } from "@/lib/agent-templates";
import { WizardStepIndicator } from "./wizard-step-indicator";
import { WizardBusinessStep } from "./wizard-business-step";
import { WizardPurposeStep } from "./wizard-purpose-step";
import { KnowledgeStep } from "./wizard-knowledge-step";
import { WizardPersonaStep } from "./wizard-persona-step";
import { WizardPreviewStep } from "./wizard-preview-step";
import { WizardPublishStep } from "./wizard-publish-step";
import type { PendingSource } from "./wizard-shared";
import { pnext } from "./wizard-shared";

import { CircleAlert, History, Rocket } from "lucide-react";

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

  // Dirty-guard: any field edit (steps 0–3) marks the wizard "touched"; a
  // close attempt then asks before discarding. A ref — only read at close
  // time, no re-render needed.
  const touchedRef = React.useRef(false);
  const [confirmDiscard, setConfirmDiscard] = React.useState(false);

  // Step body scroller — reset to the top on every step change so a long
  // step never leaves the next one scrolled into the middle.
  const bodyRef = React.useRef<HTMLDivElement | null>(null);
  React.useEffect(() => {
    bodyRef.current?.scrollTo({ top: 0 });
  }, [step]);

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
      touchedRef.current = false;
      setConfirmDiscard(false);
      setDraftResume(null);
      setResumeDismissed(false);
    }
  }, [open, activeOrg?.name]);

  // Draft resume (ISSUE-110 P5, S0 fix): the wizard persists the DRAFT agent
  // the moment it reaches Preview — closing there and re-entering (or opening
  // the wizard from onboarding again) used to start a fresh wizard and mint a
  // SECOND draft on the next Preview pass, silently eating plan agent quota.
  // On open, surface the newest org DRAFT and offer a one-tap resume: fields
  // prefill from the persisted agent row and the wizard lands on the knowledge
  // step (ensureCreated PATCH-updates the same agent afterward — no duplicate).
  const [draftResume, setDraftResume] = React.useState<AgentDTO | null>(null);
  const [resumeDismissed, setResumeDismissed] = React.useState(false);
  React.useEffect(() => {
    if (!open) return;
    let alive = true;
    qc.fetchQuery({ queryKey: ["agents"], queryFn: api.agents.list })
      .then((list) => {
        if (!alive) return;
        const drafts = list
          .filter((a) => a.status === "DRAFT")
          .sort((a, b) => (b.updatedAt ?? "").localeCompare(a.updatedAt ?? ""));
        setDraftResume(drafts[0] ?? null);
      })
      .catch(() => {
        /* agents list unavailable — no resume offer; wizard still works */
      });
    return () => {
      alive = false;
    };
  }, [open, qc]);

  const resumeDraft = async (a: AgentDTO) => {
    setCreated(a);
    setDescription(a.description ?? "");
    setPurpose(a.purpose);
    setAgentName(a.name);
    setTone(a.tone);
    setGreeting(a.greeting ?? "");
    setLanguage(a.defaultLanguage === "en" ? "en" : "ar");
    setResponseLength(a.responseLength);
    setBusinessName(activeOrg?.name ?? a.name);
    nameTouched.current = true; // the agent already carries its real name
    touchedRef.current = false; // resuming a saved draft is not unsaved work
    setDraftResume(null);
    setPending([]); // the draft's sources live server-side; new adds go through the normal flow
    try {
      const sources = await api.knowledge.list({ agentId: a.id });
      setKnCount(sources.length);
    } catch {
      setKnCount(0);
    }
    setStep(2);
  };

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
    const okKeys = new Set<string>();
    const progId = toast.loading(t("agents.creating"));
    for (const s of pending) {
      done += 1;
      toast.loading(t("agents.creatingSources", { done: fmtNumber(done, lang), total: fmtNumber(pending.length, lang) }), { id: progId });
      try {
        if (s.kind === "TEXT") await api.knowledge.addText({ title: s.title, text: s.text ?? "", agentId: agent.id, type: "TEXT" });
        else if (s.kind === "URL") await api.knowledge.addUrl({ url: s.url ?? "", agentId: agent.id });
        else if (s.kind === "FAQ") await api.knowledge.addFaq({ question: s.question ?? "", answer: s.answer ?? "", agentId: agent.id });
        okCount += 1; // only successful adds count toward the knowledge summary
        okKeys.add(s.key);
      } catch (err) {
        // Name the EXACT failed source (ISSUE-110 phase 5) — a generic error
        // left the user guessing which of the pending rows to fix.
        toast.error(t("agents.sourceFailed", { title: s.title }), { description: errorMessage(err) });
      }
    }
    toast.dismiss(progId);
    if (okCount > 0) setKnCount((c) => c + okCount);
    // FAILED sources stay in the pending list (ISSUE-110 phase 5): going Back
    // to the knowledge step shows them for edit / removal / retry — advancing
    // through Preview re-runs this loop for whatever remains.
    setPending((p) => p.filter((x) => !okKeys.has(x.key)));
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
      // Persisted — no longer "unsaved edits" (ISSUE-107): closing the wizard
      // at Preview/Publish must not offer a false discard dialog.
      touchedRef.current = false;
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

  /** Indicator jump — COMPLETED steps only (target < current). */
  const jumpToStep = (target: number) => {
    if (target >= step || creating || publishing) return;
    setStepError(null);
    setStep(target);
  };

  /** Close guard — a touched wizard asks before discarding (Esc / X / overlay / skip). */
  const requestClose = () => {
    if (touchedRef.current) {
      setConfirmDiscard(true);
      return;
    }
    onClose();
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
      // Simplified main flow (ISSUE-110 phase 5): Add knowledge → Test →
      // Publish → INSTALL WIDGET — landing on the agent's channels tab puts
      // the embed snippet one screen after the publish click.
      navigate("agent-detail", { agentId: created.id, agentTab: "channels" });
    } catch (err) {
      toast.error(t("agents.publishInvalid"), { description: errorMessage(err) });
    } finally {
      setPublishing(false);
    }
  };

  const addPending = (s: Omit<PendingSource, "key">) => setPending((p) => [...p, { ...s, key: pnext() }]);

  /** Field-setter wrapper that marks the wizard dirty (used for steps 0–3). */
  const touch = <T,>(setter: (v: T) => void) => (v: T) => {
    touchedRef.current = true;
    setter(v);
  };

  // Saudi business templates: one tap fills the business description (which
  // becomes the agent's instructions), the greeting, and a purpose that fits
  // the trade — with the Saudi tone. All fields stay editable afterward.
  const applyTemplate = React.useCallback(
    (id: string) => {
      const tpl = AGENT_TEMPLATES.find((x) => x.id === id);
      if (!tpl) return;
      touchedRef.current = true;
      setTplId(id);
      setDescription(tpl.description[lang]);
      setGreeting(tpl.greeting[lang]);
      setPurpose(tpl.purpose);
      setTone("SAUDI");
    },
    [lang],
  );

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) requestClose(); }}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t("agents.wizardTitle")}</DialogTitle>
          <DialogDescription className="sr-only">{t("agents.wizardTitle")}</DialogDescription>
        </DialogHeader>

        {/* Step indicator — completed steps navigate back */}
        <WizardStepIndicator step={step} onStepClick={jumpToStep} />

        {/* Step-level validation error — ABOVE the scrollable body so it is
            always visible, even when the body is scrolled deep. */}
        {stepError ? (
          <Alert variant="destructive" id="wz-step-error" role="alert" aria-live="assertive">
            <CircleAlert aria-hidden />
            <AlertDescription>{stepError}</AlertDescription>
          </Alert>
        ) : null}

        {/* Step body — keyed so each step re-runs its entrance animation */}
        <div ref={bodyRef} className="scroll-slim max-h-[55vh] min-h-72 overflow-y-auto pe-1">
          <div key={step} className="animate-in fade-in slide-in-from-bottom-1 duration-200">
            {step === 0 ? (
              <>
                {draftResume && !resumeDismissed && !created ? (
                  <Alert className="mb-4">
                    <History aria-hidden />
                    <AlertTitle>{t("agents.draftResumeTitle")}</AlertTitle>
                    <AlertDescription>
                      <span className="block">{t("agents.draftResumeDesc", { name: draftResume.name })}</span>
                      <span className="mt-3 flex flex-wrap items-center gap-2">
                        <Button size="sm" onClick={() => { void resumeDraft(draftResume); }}>
                          {t("agents.draftResumeAction")}
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="text-muted-foreground"
                          onClick={() => setResumeDismissed(true)}
                        >
                          {t("agents.draftResumeFresh")}
                        </Button>
                      </span>
                    </AlertDescription>
                  </Alert>
                ) : null}
                <WizardBusinessStep
                businessName={businessName}
                setBusinessName={touch(setBusinessName)}
                website={website}
                setWebsite={touch(setWebsite)}
                description={description}
                setDescription={touch(setDescription)}
                tplId={tplId}
                applyTemplate={applyTemplate}
                stepError={stepError}
              />
              </>
            ) : null}

            {step === 1 ? <WizardPurposeStep purpose={purpose} setPurpose={touch(setPurpose)} /> : null}

            {step === 2 ? <KnowledgeStep pending={pending} onAdd={touch(addPending)} onRemove={(key) => { touchedRef.current = true; setPending((p) => p.filter((x) => x.key !== key)); }} /> : null}

            {step === 3 ? (
              <WizardPersonaStep
                agentName={agentName}
                setAgentName={touch(setAgentName)}
                nameTouchedRef={nameTouched}
                tone={tone}
                setTone={touch(setTone)}
                greeting={greeting}
                setGreeting={touch(setGreeting)}
                language={language}
                setLanguage={touch(setLanguage)}
                responseLength={responseLength}
                setResponseLength={touch(setResponseLength)}
              />
            ) : null}

            {step === 4 ? (
              <WizardPreviewStep
                creating={creating}
                createError={createError}
                created={created}
                agentName={agentName}
                greeting={greeting}
                failedCount={created ? pending.length : 0}
                onRetry={() => { void ensureCreated(); }}
              />
            ) : null}

            {step === 5 ? (
              <WizardPublishStep
                agentName={agentName}
                purpose={purpose}
                knCount={knCount}
                tone={tone}
                publicId={created?.publicId ?? null}
                onConnectWhatsApp={() => {
                  onClose();
                  navigate("channels");
                }}
              />
            ) : null}
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-2 border-t pt-3">
          <div>
            {step < 4 && !created ? (
              <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={requestClose}>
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
            {step === 4 ? (
              // Exit without publishing — the DRAFT is already persisted, so
              // this is a safe early exit (outline; Next stays the single
              // primary). No `created` = creation failed — Finish would
              // silently discard the whole draft; the retry card is the only
              // way forward.
              <Button variant="outline" onClick={finish} disabled={creating || !!createError}>
                {t("common.finish")}
              </Button>
            ) : null}
            {step < 5 ? (
              // step < 5 (not < 4): the preview step advances to the publish
              // summary — the step indicator advertises it ("Publish", 6 of 6)
              // and WizardPublishStep + publish() exist for it, but the footer
              // only offered Finish, leaving step 5 unreachable dead UI
              // (regression of the issue-101 B3 fix). At step 4 a failed
              // creation blocks Next too — the retry card is the only way on.
              <Button onClick={() => { void next(); }} disabled={creating || (step === 4 && !!createError)}>
                {creating ? <Spinner /> : null}
                {t("common.next")}
              </Button>
            ) : null}
            {step === 5 ? (
              <>
                <Button variant="outline" onClick={finish} disabled={publishing}>
                  {t("common.finish")}
                </Button>
                <Button onClick={() => { void publish(); }} disabled={publishing || !created || creating}>
                  {publishing ? <Spinner /> : <Rocket aria-hidden />}
                  {t("agents.publish")}
                </Button>
              </>
            ) : null}
          </div>
        </div>

        {/* Dirty-guard confirm — mirrors the agent-detail unsaved-changes dialog */}
        <AlertDialog open={confirmDiscard} onOpenChange={(o) => { if (!o) setConfirmDiscard(false); }}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{t("agents.unsavedTitle")}</AlertDialogTitle>
              <AlertDialogDescription>{t("agents.unsavedDesc")}</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>{t("agents.unsavedStay")}</AlertDialogCancel>
              <AlertDialogAction
                className={destructiveDialogAction}
                onClick={() => {
                  setConfirmDiscard(false);
                  touchedRef.current = false;
                  onClose();
                }}
              >
                {t("agents.unsavedLeave")}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </DialogContent>
    </Dialog>
  );
}
