"use client";
import * as React from "react";
import { useMutation } from "@tanstack/react-query";
import { api, errorMessage } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { fmtNumber } from "@/lib/format";
import type { AgentActions, AgentDTO } from "@/lib/types";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { EmptyState, SectionCard, Spinner } from "@/components/shared/ui-bits";
import { ChevronDown, Plus, Trash2, Webhook, X } from "lucide-react";
import {
  MAX_CUSTOM_ACTIONS, MAX_HEADER_ROWS,
  draftFromStored, draftsToWire, newCustomActionDraft, newRowId, splitKeywords, validateDrafts,
} from "./custom-actions";
import type { CaFieldErrors, CustomActionDraft } from "./custom-actions";

/* ─────────────────────────── Actions tab ──────────────────────────── */

/** Last-saved snapshot of the actions draft — custom actions compared in wire form. */
type ActBaseline = {
  captureLead: boolean;
  appointmentBooking: boolean;
  escalateOnUnknown: boolean;
  services: string;
  customActions: string;
};

function actBaselineOf(a: AgentDTO): ActBaseline {
  const ax = (a.actions ?? {}) as AgentActions;
  return {
    captureLead: Boolean(ax.captureLead),
    appointmentBooking: Boolean(ax.appointmentBooking),
    escalateOnUnknown: ax.escalateOnUnknown !== false,
    services: JSON.stringify(ax.appointmentServices ?? []),
    customActions: JSON.stringify(draftsToWire(((ax.customActions ?? []).slice(0, MAX_CUSTOM_ACTIONS)).map(draftFromStored))),
  };
}

export function ActionsTab({ agent, canManage, invalidate, onDirtyChange }: { agent: AgentDTO; canManage: boolean; invalidate: () => void; onDirtyChange?: (dirty: boolean) => void }) {
  const { t, lang } = useI18n();

  const [captureLead, setCaptureLead] = React.useState(Boolean(agent.actions?.captureLead));
  const [appointmentBooking, setAppointmentBooking] = React.useState(Boolean(agent.actions?.appointmentBooking));
  const [escalateOnUnknown, setEscalateOnUnknown] = React.useState(agent.actions?.escalateOnUnknown !== false);
  const [services, setServices] = React.useState<string[]>(agent.actions?.appointmentServices ?? []);
  const [serviceInput, setServiceInput] = React.useState("");
  // Custom AI actions (Task 4-b) — drafts keep headers as rows and keywords as
  // raw comma text while typing; draftsToWire() converts on save.
  const [customActions, setCustomActions] = React.useState<CustomActionDraft[]>(() =>
    ((agent.actions as AgentActions | undefined)?.customActions ?? []).slice(0, MAX_CUSTOM_ACTIONS).map(draftFromStored),
  );
  const [caErrors, setCaErrors] = React.useState<Record<string, CaFieldErrors>>({});
  const [openCaIds, setOpenCaIds] = React.useState<string[]>([]);
  const [baseline, setBaseline] = React.useState<ActBaseline>(() => actBaselineOf(agent));

  const seededActionsRef = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (seededActionsRef.current === agent.id) return;
    seededActionsRef.current = agent.id;
    setBaseline(actBaselineOf(agent));
    setCaptureLead(Boolean(agent.actions?.captureLead));
    setAppointmentBooking(Boolean(agent.actions?.appointmentBooking));
    setEscalateOnUnknown(agent.actions?.escalateOnUnknown !== false);
    setServices(agent.actions?.appointmentServices ?? []);
    setCustomActions(((agent.actions as AgentActions | undefined)?.customActions ?? []).slice(0, MAX_CUSTOM_ACTIONS).map(draftFromStored));
    setCaErrors({});
    setOpenCaIds([]);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- field-scoped by design: `agent` gets a new object identity on every background refetch; depending on it wholesale would clobber in-progress draft edits; re-sync only on field change
  }, [agent.id, agent.actions]);

  const saveMut = useMutation({
    mutationFn: (actions: AgentActions) => api.agents.update(agent.id, { actions }),
    onSuccess: () => {
      toast.success(t("agents.savedToast"));
      invalidate();
      setCaErrors({});
    },
    onError: (err) => {
      // Failed save restores the agent baseline so the form stays dirty.
      setBaseline(actBaselineOf(agent));
      toast.error(t("common.error"), { description: errorMessage(err) });
    },
  });

  // Dirty = draft differs from the last saved snapshot; reported up so the
  // parent can demand confirmation before a tab switch unmounts the form.
  const dirty =
    captureLead !== baseline.captureLead ||
    appointmentBooking !== baseline.appointmentBooking ||
    escalateOnUnknown !== baseline.escalateOnUnknown ||
    JSON.stringify(services) !== baseline.services ||
    JSON.stringify(draftsToWire(customActions)) !== baseline.customActions;

  React.useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);

  const save = () => {
    const errs = validateDrafts(customActions);
    setCaErrors(errs);
    const errIds = Object.keys(errs);
    if (errIds.length) {
      setOpenCaIds((prev) => Array.from(new Set([...prev, ...errIds]))); // surface the broken cards
      toast.error(t("common.error"), { description: t("wactions.caFixErrors") });
      return;
    }
    setBaseline({
      captureLead,
      appointmentBooking,
      escalateOnUnknown,
      services: JSON.stringify(services),
      customActions: JSON.stringify(draftsToWire(customActions)),
    });
    saveMut.mutate({
      captureLead,
      appointmentBooking,
      appointmentServices: appointmentBooking ? services : [],
      escalateOnUnknown,
      customActions: draftsToWire(customActions),
    });
  };

  const addCa = () => {
    if (customActions.length >= MAX_CUSTOM_ACTIONS) return;
    const d = newCustomActionDraft();
    setCustomActions((prev) => [...prev, d]);
    setOpenCaIds((prev) => [...prev, d.id]); // new cards start expanded, ready to fill
  };
  const removeCa = (id: string) => {
    setCustomActions((prev) => prev.filter((d) => d.id !== id));
    setOpenCaIds((prev) => prev.filter((x) => x !== id));
    setCaErrors((prev) => {
      if (!(id in prev)) return prev;
      const next = { ...prev };
      delete next[id];
      return next;
    });
  };
  const toggleCa = (id: string) =>
    setOpenCaIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  // Any edit clears the card's stale errors — the next save re-validates.
  const updateCa = (id: string, patch: Partial<CustomActionDraft>) => {
    setCustomActions((prev) => prev.map((d) => (d.id === id ? { ...d, ...patch } : d)));
    setCaErrors((prev) => {
      if (!(id in prev)) return prev;
      const next = { ...prev };
      delete next[id];
      return next;
    });
  };

  const addService = () => {
    const s = serviceInput.trim();
    if (!s || services.includes(s)) {
      setServiceInput("");
      return;
    }
    setServices((prev) => [...prev, s]);
    setServiceInput("");
  };

  return (
    <SectionCard title={t("agents.actTitle")} subtitle={t("agents.actSub")}>
      <div className="flex flex-col gap-3">
        <fieldset disabled={!canManage} className="flex flex-col gap-3 disabled:opacity-70">
          <ActionRow
            checked={captureLead}
            onCheckedChange={setCaptureLead}
            title={t("agents.actCaptureLeadTitle")}
            desc={t("agents.actCaptureLeadDesc")}
          />
          <ActionRow
            checked={appointmentBooking}
            onCheckedChange={setAppointmentBooking}
            title={t("agents.actAppointmentTitle")}
            desc={t("agents.actAppointmentDesc")}
          />
          {appointmentBooking ? (
            <div className="flex flex-col gap-2 rounded-xl border p-4">
              <Label htmlFor="ag-services">{t("agents.actServices")}</Label>
              <Input
                id="ag-services"
                value={serviceInput}
                onChange={(e) => setServiceInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addService();
                  }
                }}
                placeholder={t("agents.actServicesPh")}
              />
              {services.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {services.map((s) => (
                    <Badge key={s} variant="secondary" className="gap-1 py-1 ps-2.5">
                      {s}
                      {/* Kit removal affordance — X icon in a ghost chip button
                          (was a bare × text glyph, off-grammar with the
                          channels-tab removal buttons). */}
                      <button
                        type="button"
                        onClick={() => setServices((prev) => prev.filter((x) => x !== s))}
                        className="flex size-5 items-center justify-center rounded-full text-muted-foreground transition-colors hover:text-destructive focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
                        aria-label={`${t("common.remove")}: ${s}`}
                      >
                        <X className="size-3" aria-hidden />
                      </button>
                    </Badge>
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}
          <ActionRow
            checked={escalateOnUnknown}
            onCheckedChange={setEscalateOnUnknown}
            title={t("agents.actEscalateTitle")}
            desc={t("agents.actEscalateDesc")}
          />
        </fieldset>

        {/* Custom AI actions — the card header/trigger stays outside any
            fieldset so view-only roles can still expand and read; the fields
            are gated by their own fieldset inside CustomActionCard. */}
        <div className="rounded-xl border p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-sm font-semibold">{t("wactions.caTitle")}</div>
              <p className="mt-0.5 text-xs text-muted-foreground">{t("wactions.caSub")}</p>
            </div>
            <Badge variant="secondary" className="shrink-0 tabular-nums">
              {fmtNumber(customActions.length, lang)} / {fmtNumber(MAX_CUSTOM_ACTIONS, lang)}
            </Badge>
          </div>

          {customActions.length === 0 ? (
            <EmptyState compact icon={Webhook} title={t("wactions.caEmpty")} className="mt-1" />
          ) : (
            <div className="mt-3 flex flex-col gap-2">
              {customActions.map((d) => (
                <CustomActionCard
                  key={d.id}
                  draft={d}
                  errors={caErrors[d.id]}
                  open={openCaIds.includes(d.id)}
                  canManage={canManage}
                  onToggle={() => toggleCa(d.id)}
                  onRemove={() => removeCa(d.id)}
                  onUpdate={(patch) => updateCa(d.id, patch)}
                />
              ))}
            </div>
          )}

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={addCa}
              disabled={!canManage || customActions.length >= MAX_CUSTOM_ACTIONS}
            >
              <Plus className="size-4" aria-hidden />
              {t("wactions.caAdd")}
            </Button>
            {customActions.length >= MAX_CUSTOM_ACTIONS ? (
              <span className="text-xs text-muted-foreground">{t("wactions.caMaxReached")}</span>
            ) : null}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Button onClick={save} disabled={!canManage || saveMut.isPending}>
            {saveMut.isPending ? <Spinner /> : null}
            {t("common.save")}
          </Button>
          {!canManage ? <span className="text-xs text-muted-foreground">{t("agents.noPermission")}</span> : null}
        </div>
      </div>
    </SectionCard>
  );
}

function ActionRow({ checked, onCheckedChange, title, desc }: { checked: boolean; onCheckedChange: (v: boolean) => void; title: string; desc: string }) {
  return (
    <div className="flex items-start justify-between gap-3 rounded-xl border p-4">
      <div className="min-w-0">
        <div className="text-sm font-semibold">{title}</div>
        <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{desc}</p>
      </div>
      <Switch checked={checked} onCheckedChange={onCheckedChange} aria-label={title} className="mt-0.5 shrink-0" />
    </div>
  );
}

/**
 * Inline validation error under an editor field — `k` is a wactions.* dict key.
 * `id` must be referenced by the offending input's aria-describedby.
 */
function FieldError({ k, id }: { k?: string; id: string }) {
  const { t } = useI18n();
  if (!k) return null;
  return (
    <p id={id} className="text-xs text-destructive" role="alert">
      {t(k)}
    </p>
  );
}

/** One custom AI action card — collapsed header row + expandable editor body. */
function CustomActionCard({
  draft,
  errors,
  open,
  canManage,
  onToggle,
  onRemove,
  onUpdate,
}: {
  draft: CustomActionDraft;
  errors?: CaFieldErrors;
  open: boolean;
  canManage: boolean;
  onToggle: () => void;
  onRemove: () => void;
  onUpdate: (patch: Partial<CustomActionDraft>) => void;
}) {
  const { t, lang } = useI18n();
  const hasErrors = Boolean(errors && Object.keys(errors).length);
  const name = draft.name.trim();
  const kwCount = splitKeywords(draft.keywordsRaw).length;
  // Host for the collapsed metadata line — parse failures fall back to the raw URL.
  const host = React.useMemo(() => {
    const raw = draft.url.trim();
    if (!raw) return null;
    try {
      return new URL(raw).host;
    } catch {
      return raw;
    }
  }, [draft.url]);

  const updateHeaderRow = (i: number, patch: Partial<{ key: string; value: string }>) =>
    onUpdate({ headerRows: draft.headerRows.map((h, j) => (j === i ? { ...h, ...patch } : h)) });
  const removeHeaderRow = (i: number) => onUpdate({ headerRows: draft.headerRows.filter((_, j) => j !== i) });
  const addHeaderRow = () => {
    if (draft.headerRows.length >= MAX_HEADER_ROWS) return;
    onUpdate({ headerRows: [...draft.headerRows, { _id: newRowId(), key: "", value: "" }] });
  };

  return (
    <Collapsible open={open} onOpenChange={onToggle} className="rounded-lg border bg-background">
      <div className="flex items-center gap-1 p-1.5">
        <CollapsibleTrigger asChild>
          <button
            type="button"
            className="flex min-w-0 flex-1 items-center gap-2 rounded-md px-2 py-2 text-start transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
            aria-label={t("wactions.caToggle")}
            aria-describedby={hasErrors ? `ca-errors-${draft.id}` : undefined}
          >
            <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} aria-hidden />
            <span className="truncate text-sm font-medium">{name || t("wactions.caUnnamed")}</span>
            <Badge variant="outline" className="shrink-0 font-mono text-3xs">
              {draft.method}
            </Badge>
            {/* Needs-fixing state — a labeled destructive Badge replaces the
                sight-only dot (screen readers and color-blind users both win). */}
            {hasErrors ? (
              <Badge
                id={`ca-errors-${draft.id}`}
                variant="destructive"
                className="ms-auto shrink-0 text-3xs"
                title={t("wactions.hasErrors")}
                aria-label={t("wactions.hasErrors")}
              >
                {t("wactions.hasErrors")}
              </Badge>
            ) : null}
          </button>
        </CollapsibleTrigger>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-11 shrink-0 text-muted-foreground hover:text-destructive sm:size-9"
          onClick={onRemove}
          disabled={!canManage}
          aria-label={t("wactions.caDelete")}
        >
          <Trash2 className="size-4" aria-hidden />
        </Button>
      </div>
      {/* Collapsed metadata — method · host · trigger-keyword count. */}
      {!open ? (
        <div className="px-3.5 pb-2.5 text-2xs text-muted-foreground">
          <span className="tabular-nums">
            {host ? (
              <>
                <span dir="ltr" className="font-mono">{host}</span>
                {" · "}
              </>
            ) : null}
            {t("wactions.kwCount", { count: fmtNumber(kwCount, lang) })}
          </span>
        </div>
      ) : null}
      <CollapsibleContent>
        <fieldset disabled={!canManage} className="flex flex-col gap-4 border-t p-4 disabled:opacity-70">
          <div className="grid gap-4 sm:grid-cols-[1fr_auto]">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`ca-name-${draft.id}`}>{t("wactions.caName")}</Label>
              <Input
                id={`ca-name-${draft.id}`}
                value={draft.name}
                maxLength={60}
                onChange={(e) => onUpdate({ name: e.target.value })}
                placeholder={t("wactions.caNamePh")}
                aria-invalid={Boolean(errors?.name)}
                aria-describedby={errors?.name ? `${draft.id}-name-error` : undefined}
              />
              <FieldError id={`${draft.id}-name-error`} k={errors?.name} />
            </div>
            <div className="flex flex-col gap-1.5 sm:w-32">
              <Label htmlFor={`ca-method-${draft.id}`}>{t("wactions.caMethod")}</Label>
              <Select value={draft.method} onValueChange={(v) => onUpdate({ method: v === "POST" ? "POST" : "GET" })}>
                <SelectTrigger id={`ca-method-${draft.id}`} aria-label={t("wactions.caMethod")}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="GET">GET</SelectItem>
                  <SelectItem value="POST">POST</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`ca-desc-${draft.id}`}>{t("wactions.caDesc")}</Label>
            <Textarea
              id={`ca-desc-${draft.id}`}
              rows={2}
              value={draft.description}
              maxLength={200}
              onChange={(e) => onUpdate({ description: e.target.value })}
              placeholder={t("wactions.caDescPh")}
              className="scroll-slim"
              aria-invalid={Boolean(errors?.desc)}
              aria-describedby={errors?.desc ? `${draft.id}-desc-error` : undefined}
            />
            <FieldError id={`${draft.id}-desc-error`} k={errors?.desc} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`ca-url-${draft.id}`}>{t("wactions.caUrl")}</Label>
            <Input
              id={`ca-url-${draft.id}`}
              dir="ltr"
              value={draft.url}
              maxLength={500}
              onChange={(e) => onUpdate({ url: e.target.value })}
              placeholder={t("wactions.caUrlPh")}
              className="font-mono text-xs"
              aria-invalid={Boolean(errors?.url)}
              aria-describedby={cn(errors?.url ? `${draft.id}-url-error` : undefined, !errors?.url ? `ca-url-hint-${draft.id}` : undefined)}
            />
            <p id={`ca-url-hint-${draft.id}`} className="text-xs text-muted-foreground">{t("wactions.caUrlHint")}</p>
            <FieldError id={`${draft.id}-url-error`} k={errors?.url} />
          </div>
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Label>{t("wactions.caHeaders")}</Label>
              <span className="text-xs text-muted-foreground">{t("wactions.caHeadersHint")}</span>
            </div>
            {draft.headerRows.map((h, i) => (
              <div key={h._id} className="flex flex-col gap-1">
                <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-center gap-2">
                  <Input
                    dir="ltr"
                    value={h.key}
                    maxLength={50}
                    onChange={(e) => updateHeaderRow(i, { key: e.target.value })}
                    placeholder={t("wactions.caHeaderKeyPh")}
                    className="font-mono text-xs"
                    aria-invalid={Boolean(errors?.headers?.[i] === "key")}
                    aria-describedby={errors?.headers?.[i] === "key" ? `${draft.id}-header-${i}-error` : undefined}
                  />
                  <Input
                    dir="ltr"
                    value={h.value}
                    maxLength={200}
                    onChange={(e) => updateHeaderRow(i, { value: e.target.value })}
                    placeholder={t("wactions.caHeaderValuePh")}
                    className="font-mono text-xs"
                    aria-invalid={Boolean(errors?.headers?.[i] === "value")}
                    aria-describedby={errors?.headers?.[i] === "value" ? `${draft.id}-header-${i}-error` : undefined}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-11 shrink-0 text-muted-foreground hover:text-destructive sm:size-9"
                    onClick={() => removeHeaderRow(i)}
                    aria-label={t("wactions.caRemoveHeader")}
                  >
                    <X className="size-4" aria-hidden />
                  </Button>
                </div>
                {errors?.headers?.[i] ? <FieldError id={`${draft.id}-header-${i}-error`} k={errors.headers[i] === "key" ? "wactions.errHeaderKey" : "wactions.errHeaderValue"} /> : null}
              </div>
            ))}
            <Button type="button" variant="outline" size="sm" onClick={addHeaderRow} disabled={draft.headerRows.length >= MAX_HEADER_ROWS}>
              <Plus className="size-4" aria-hidden />
              {t("wactions.caAddHeader")}
            </Button>
          </div>
          {draft.method === "POST" ? (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`ca-body-${draft.id}`}>{t("wactions.caBody")}</Label>
              <Textarea
                id={`ca-body-${draft.id}`}
                dir="ltr"
                rows={3}
                value={draft.body}
                maxLength={1000}
                onChange={(e) => onUpdate({ body: e.target.value })}
                placeholder={t("wactions.caBodyPh")}
                className="scroll-slim font-mono text-xs"
                aria-invalid={Boolean(errors?.body)}
                aria-describedby={errors?.body ? `${draft.id}-body-error` : undefined}
              />
              <p className="text-xs text-muted-foreground">{t("wactions.caBodyHint")}</p>
              <FieldError id={`${draft.id}-body-error`} k={errors?.body} />
            </div>
          ) : null}
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`ca-kw-${draft.id}`}>{t("wactions.caKeywords")}</Label>
            <Input
              id={`ca-kw-${draft.id}`}
              value={draft.keywordsRaw}
              onChange={(e) => onUpdate({ keywordsRaw: e.target.value })}
              placeholder={t("wactions.caKeywordsPh")}
              aria-invalid={Boolean(errors?.keywords)}
              aria-describedby={cn(errors?.keywords ? `${draft.id}-kw-error` : undefined, !errors?.keywords ? `ca-kw-hint-${draft.id}` : undefined)}
            />
            <p id={`ca-kw-hint-${draft.id}`} className="text-xs text-muted-foreground">{t("wactions.caKeywordsHint")}</p>
            <FieldError id={`${draft.id}-kw-error`} k={errors?.keywords} />
          </div>
        </fieldset>
      </CollapsibleContent>
    </Collapsible>
  );
}
