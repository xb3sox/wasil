"use client";
import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, errorMessage } from "@/lib/api";
import { useApp } from "@/lib/store";
import { useI18n } from "@/lib/i18n";
import type { AgentDTO, AgentPurpose, BusinessHoursConfig, BusinessHoursDayKey, BusinessHoursWindow } from "@/lib/types";
import { toast } from "sonner";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { SectionCard, Spinner, destructiveDialogAction, UsageMeter } from "@/components/shared/ui-bits";
import { Plus, Trash2, X } from "lucide-react";

/* ─────────────────────────── Settings tab ─────────────────────────── */

/* ISSUE-127 C2 — caps mirror src/lib/server/business-hours.ts (the zod schema
   lives server-side and must not ride into the client bundle, so the two
   numbers are restated here). */
const MAX_WINDOWS_PER_DAY = 3;
const MAX_AWAY_MESSAGE_LENGTH = 300;

/** Saudi week order: day 0 = Sunday … day 6 = Saturday (engine key space). */
const DAY_ORDER = ["0", "1", "2", "3", "4", "5", "6"] as const satisfies readonly BusinessHoursDayKey[];

/** Window inserted by "add window" — typical Saudi office/clinic hours. */
const DEFAULT_WINDOW: BusinessHoursWindow = { open: "09:00", close: "17:00" };

type DaysDraft = Record<BusinessHoursDayKey, BusinessHoursWindow[]>;

/** Normalizes a stored config into a full 7-day draft (missing days = closed). */
function daysDraftOf(cfg: BusinessHoursConfig | undefined | null): DaysDraft {
  const out = {} as DaysDraft;
  for (const d of DAY_ORDER) {
    const windows = cfg?.days?.[d];
    out[d] = Array.isArray(windows)
      ? windows.slice(0, MAX_WINDOWS_PER_DAY).map((w) => ({ open: w.open, close: w.close }))
      : [];
  }
  return out;
}

/** Last-saved snapshot of the settings draft — the dirty flag compares against it. */
type SetBaseline = {
  name: string;
  description: string;
  purpose: AgentPurpose;
  limitRaw: string;
  bhEnabled: boolean;
  bhAway: string;
  bhDays: string;
};

function metaBaselineOf(a: AgentDTO): SetBaseline {
  return {
    name: a.name,
    description: a.description ?? "",
    purpose: a.purpose,
    limitRaw: a.usageLimitMessages != null ? String(a.usageLimitMessages) : "",
    bhEnabled: Boolean(a.businessHours?.enabled),
    bhAway: a.businessHours?.awayMessage ?? "",
    bhDays: JSON.stringify(daysDraftOf(a.businessHours)),
  };
}

export function SettingsTab({ agent, canManage, canDelete, invalidate, onDirtyChange }: { agent: AgentDTO; canManage: boolean; canDelete: boolean; invalidate: () => void; onDirtyChange?: (dirty: boolean) => void }) {
  const { t, lang } = useI18n();
  const qc = useQueryClient();
  const navigate = useApp((s) => s.navigate);

  const [name, setName] = React.useState(agent.name);
  const [description, setDescription] = React.useState(agent.description ?? "");
  const [purpose, setPurpose] = React.useState<AgentPurpose>(agent.purpose);
  const [limitRaw, setLimitRaw] = React.useState(agent.usageLimitMessages != null ? String(agent.usageLimitMessages) : "");
  const [limitError, setLimitError] = React.useState(false);
  // Business hours (ISSUE-127 C2) — draft keeps all 7 days; an empty window
  // list is the per-day "closed" state.
  const [bhEnabled, setBhEnabled] = React.useState(() => Boolean(agent.businessHours?.enabled));
  const [bhDays, setBhDays] = React.useState<DaysDraft>(() => daysDraftOf(agent.businessHours));
  const [bhAway, setBhAway] = React.useState(agent.businessHours?.awayMessage ?? "");
  const [baseline, setBaseline] = React.useState<SetBaseline>(() => metaBaselineOf(agent));

  // Org-level live usage (shared cache with app-shell/billing) — surfaces next
  // to the limit input so the number being edited has a "so what" beside it.
  const usageQ = useQuery({ queryKey: ["usage-summary"], queryFn: () => api.usage.summary(), staleTime: 30_000 });

  const seededMetaRef = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (seededMetaRef.current === agent.id) return;
    seededMetaRef.current = agent.id;
    setBaseline(metaBaselineOf(agent));
    setName(agent.name);
    setDescription(agent.description ?? "");
    setPurpose(agent.purpose);
    setLimitRaw(agent.usageLimitMessages != null ? String(agent.usageLimitMessages) : "");
    setBhEnabled(Boolean(agent.businessHours?.enabled));
    setBhDays(daysDraftOf(agent.businessHours));
    setBhAway(agent.businessHours?.awayMessage ?? "");
  // eslint-disable-next-line react-hooks/exhaustive-deps -- field-scoped by design: `agent` gets a new object identity on every background refetch; depending on it wholesale would clobber in-progress draft edits; re-sync only on field change
  }, [agent.id, agent.name, agent.description, agent.purpose, agent.usageLimitMessages, agent.businessHours]);

  // Days with a half-filled window (exactly one bound set) — native time inputs
  // only ever produce "" or "HH:MM", so this is the sole invalid state. Rows
  // are hidden while the gate is off, so incompleteness only blocks saving
  // when the schedule is actually visible/editable.
  const bhInvalidDays = bhEnabled
    ? DAY_ORDER.filter((d) => bhDays[d].some((w) => !w.open !== !w.close))
    : [];

  const saveMut = useMutation({
    mutationFn: () => {
      // Wire form: drop fully-empty windows (both bounds cleared = removed);
      // half-filled ones are impossible here — save() refuses while any exist.
      const days: BusinessHoursConfig["days"] = {};
      for (const d of DAY_ORDER) days[d] = bhDays[d].filter((w) => w.open && w.close);
      return api.agents.update(agent.id, {
        name: name.trim(),
        description: description.trim() || null,
        purpose,
        // null explicitly clears the limit — sending undefined would leave the
        // stored value untouched (the API PATCH ignores missing fields).
        usageLimitMessages: limitRaw.trim() === "" ? null : Math.floor(Number(limitRaw)),
        // ISSUE-127 C2 — hours ride the same PATCH; blank awayMessage clears
        // the override so the engine uses the localized default.
        businessHours: {
          enabled: bhEnabled,
          awayMessage: bhAway.trim() || undefined,
          days,
        },
      });
    },
    onSuccess: () => {
      toast.success(t("agents.savedToast"));
      invalidate();
      qc.invalidateQueries({ queryKey: ["agents"] });
    },
    onError: (err) => {
      // Failed save restores the agent baseline so the form stays dirty.
      setBaseline(metaBaselineOf(agent));
      toast.error(t("common.error"), { description: errorMessage(err) });
    },
  });

  // Dirty = draft differs from the last saved snapshot; reported up so the
  // parent can demand confirmation before a tab switch unmounts the form.
  const dirty =
    name !== baseline.name ||
    description !== baseline.description ||
    purpose !== baseline.purpose ||
    limitRaw !== baseline.limitRaw ||
    bhEnabled !== baseline.bhEnabled ||
    bhAway !== baseline.bhAway ||
    JSON.stringify(bhDays) !== baseline.bhDays;

  React.useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);

  const save = () => {
    const trimmed = limitRaw.trim();
    if (trimmed !== "") {
      const n = Number(trimmed);
      // Product range: 100–100000 (or empty = unlimited). NaN/0/negatives
      // previously slipped through as null (unlimited) — now surfaced inline.
      if (!Number.isFinite(n) || !Number.isInteger(n) || n < 100 || n > 100000) {
        setLimitError(true);
        return;
      }
    }
    // Incomplete hours windows block the whole save — per-day FieldErrors are
    // already visible on the offending rows.
    if (bhInvalidDays.length > 0) return;
    setLimitError(false);
    setBaseline({ name, description, purpose, limitRaw, bhEnabled, bhAway, bhDays: JSON.stringify(bhDays) });
    saveMut.mutate();
  };

  const removeMut = useMutation({
    mutationFn: () => api.agents.remove(agent.id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["agents"] });
      toast.success(t("agents.deletedToast"));
      navigate("agents");
    },
    onError: (err) => toast.error(t("common.error"), { description: errorMessage(err) }),
  });

  return (
    <div className="flex flex-col gap-4">
      <SectionCard title={t("agents.setTitle")} subtitle={t("agents.setSub")}>
        <fieldset disabled={!canManage} className="disabled:opacity-70">
          <FieldGroup className="gap-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="set-name">{t("agents.setName")}</FieldLabel>
                <Input id="set-name" value={name} onChange={(e) => setName(e.target.value)} />
              </Field>
              <Field>
                <FieldLabel htmlFor="set-purpose">{t("agents.setPurpose")}</FieldLabel>
                <Select value={purpose} onValueChange={(v) => setPurpose(v as AgentPurpose)}>
                  <SelectTrigger id="set-purpose">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="SUPPORT">{t("agents.purposeSUPPORT")}</SelectItem>
                    <SelectItem value="SALES">{t("agents.purposeSALES")}</SelectItem>
                    <SelectItem value="APPOINTMENTS">{t("agents.purposeAPPOINTMENTS")}</SelectItem>
                    <SelectItem value="GENERAL">{t("agents.purposeGENERAL")}</SelectItem>
                  </SelectContent>
                </Select>
                <FieldDescription className="text-xs">{t("agents.setPurposeHint")}</FieldDescription>
              </Field>
            </div>
            <Field>
              <FieldLabel htmlFor="set-desc">{t("agents.setDesc")}</FieldLabel>
              <Textarea id="set-desc" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} placeholder={t("agents.bizDescPh")} className="scroll-slim" />
            </Field>
            <Field className="sm:max-w-xs">
              <FieldLabel htmlFor="set-limit">{t("agents.setUsageLimit")}</FieldLabel>
              <Input
                id="set-limit"
                type="number"
                min={100}
                max={100000}
                step={1}
                inputMode="numeric"
                dir="ltr"
                value={limitRaw}
                onChange={(e) => {
                  setLimitRaw(e.target.value);
                  setLimitError(false);
                }}
                placeholder={t("agents.setUsageLimitPh")}
                aria-invalid={limitError}
                aria-describedby={limitError ? "set-limit-error" : "set-limit-hint"}
              />
              {limitError ? (
                <FieldDescription id="set-limit-error" className="text-xs text-destructive" role="alert">{t("agents.usageLimitInvalid")}</FieldDescription>
              ) : (
                <FieldDescription id="set-limit-hint" className="text-xs">{t("agents.setUsageLimitHint")}</FieldDescription>
              )}
              {/* Org-level live usage (compact meter) beside the limit input. */}
              {usageQ.data && usageQ.data.limitMessages > 0 ? (
                <div className="pt-1">
                  <UsageMeter
                    compact
                    label={t("an.usageTitle")}
                    used={usageQ.data.usedMessages}
                    limit={usageQ.data.limitMessages}
                    lang={lang}
                  />
                </div>
              ) : null}
            </Field>
            <div className="flex items-center gap-2">
              <Button onClick={save} disabled={!canManage || saveMut.isPending || !name.trim() || bhInvalidDays.length > 0}>
                {saveMut.isPending ? <Spinner /> : null}
                {t("common.save")}
              </Button>
              {!canManage ? <span className="text-xs text-muted-foreground">{t("agents.noPermission")}</span> : null}
            </div>
          </FieldGroup>
        </fieldset>
      </SectionCard>

      {/* ISSUE-127 C2 — business hours + auto-responder. Shares the general
          save flow (one PATCH); a second save row keeps the action reachable
          without scrolling back up after editing the schedule. */}
      <SectionCard title={t("agents.bhTitle")} subtitle={t("agents.bhSub")}>
        <fieldset disabled={!canManage} className="disabled:opacity-70">
          <FieldGroup className="gap-4">
            <div className="flex items-start justify-between gap-3 rounded-xl border p-4">
              <div className="min-w-0">
                <div className="text-sm font-semibold">{t("agents.bhEnabled")}</div>
                <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{t("agents.bhEnabledHint")}</p>
              </div>
              <Switch checked={bhEnabled} onCheckedChange={setBhEnabled} aria-label={t("agents.bhEnabled")} className="mt-0.5 shrink-0" />
            </div>
            {bhEnabled ? (
              <>
                <div className="flex flex-col gap-2">
                  {DAY_ORDER.map((d) => (
                    <DayHoursRow
                      key={d}
                      day={d}
                      windows={bhDays[d]}
                      invalid={bhInvalidDays.includes(d)}
                      canManage={canManage}
                      onChange={(windows) => setBhDays((prev) => ({ ...prev, [d]: windows }))}
                    />
                  ))}
                </div>
                <Field>
                  <FieldLabel htmlFor="set-bh-away">{t("agents.bhAway")}</FieldLabel>
                  <Textarea
                    id="set-bh-away"
                    rows={3}
                    maxLength={MAX_AWAY_MESSAGE_LENGTH}
                    value={bhAway}
                    onChange={(e) => setBhAway(e.target.value)}
                    placeholder={t("agents.bhAwayPh")}
                    className="scroll-slim"
                  />
                  <FieldDescription className="text-xs">{t("agents.bhAwayHint")}</FieldDescription>
                </Field>
                <p className="text-xs text-muted-foreground">{t("agents.bhTzNote")}</p>
              </>
            ) : null}
            <div className="flex items-center gap-2">
              <Button onClick={save} disabled={!canManage || saveMut.isPending || !name.trim() || bhInvalidDays.length > 0}>
                {saveMut.isPending ? <Spinner /> : null}
                {t("common.save")}
              </Button>
              {!canManage ? <span className="text-xs text-muted-foreground">{t("agents.noPermission")}</span> : null}
            </div>
          </FieldGroup>
        </fieldset>
      </SectionCard>

      {/* ADMIN-only: the server rejects DELETE for AGENT_MANAGER, so the zone
          is hidden entirely below ADMIN rather than rendered disabled. */}
      {canDelete ? (
      <section className="rounded-xl border border-destructive/30 bg-destructive/10 p-4" aria-label={t("agents.dangerTitle")}>
        <h2 className="text-sm font-semibold text-destructive">{t("agents.dangerTitle")}</h2>
        <p className="mt-1 max-w-xl text-xs leading-relaxed text-muted-foreground">{t("agents.dangerDesc")}</p>
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button variant="destructive" size="sm" className="mt-3" disabled={!canManage || removeMut.isPending}>
              {removeMut.isPending ? <Spinner /> : null}
              <Trash2 aria-hidden />
              {t("agents.dangerDelete")}
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{t("agents.deleteTitle")}</AlertDialogTitle>
              <AlertDialogDescription>{t("agents.deleteDesc", { name: agent.name })}</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
              <AlertDialogAction
                className={destructiveDialogAction}
                disabled={removeMut.isPending}
                onClick={(e) => {
                  e.preventDefault();
                  removeMut.mutate();
                }}
              >
                {removeMut.isPending ? <Spinner /> : null}
                {t("agents.dangerDelete")}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </section>
      ) : null}
    </div>
  );
}

/** One weekday of the schedule — window rows (≤3) or the closed state. */
function DayHoursRow({
  day,
  windows,
  invalid,
  canManage,
  onChange,
}: {
  day: BusinessHoursDayKey;
  windows: BusinessHoursWindow[];
  invalid: boolean;
  canManage: boolean;
  onChange: (windows: BusinessHoursWindow[]) => void;
}) {
  const { t } = useI18n();
  const dayName = t(`agents.bhDay${day}`);
  return (
    <Field data-invalid={invalid || undefined}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border p-3">
        <span className="min-w-24 shrink-0 text-sm font-medium">{dayName}</span>
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          {windows.length === 0 ? (
            <span className="text-xs text-muted-foreground">{t("agents.bhClosed")}</span>
          ) : (
            windows.map((w, i) => (
              <div key={i} className="flex items-center gap-2">
                {/* Native time inputs styled via the kit Input — dir=ltr keeps
                    HH:MM a single run inside the RTL layout. */}
                <Input
                  type="time"
                  dir="ltr"
                  value={w.open}
                  onChange={(e) => onChange(windows.map((x, j) => (j === i ? { ...x, open: e.target.value } : x)))}
                  aria-label={`${dayName} — ${t("agents.bhOpenTime")}`}
                  aria-invalid={!w.open || undefined}
                  className="w-32 tabular-nums"
                />
                <span aria-hidden className="text-xs text-muted-foreground">–</span>
                <Input
                  type="time"
                  dir="ltr"
                  value={w.close}
                  onChange={(e) => onChange(windows.map((x, j) => (j === i ? { ...x, close: e.target.value } : x)))}
                  aria-label={`${dayName} — ${t("agents.bhCloseTime")}`}
                  aria-invalid={!w.close || undefined}
                  className="w-32 tabular-nums"
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-11 shrink-0 text-muted-foreground hover:text-destructive sm:size-9"
                  onClick={() => onChange(windows.filter((_, j) => j !== i))}
                  disabled={!canManage}
                  aria-label={`${t("agents.bhRemoveWindow")} — ${dayName}`}
                >
                  <X aria-hidden />
                </Button>
              </div>
            ))
          )}
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="shrink-0"
          onClick={() => onChange([...windows, { ...DEFAULT_WINDOW }])}
          disabled={!canManage || windows.length >= MAX_WINDOWS_PER_DAY}
        >
          <Plus aria-hidden />
          {t("agents.bhAddWindow")}
        </Button>
      </div>
      {invalid ? <FieldError>{t("agents.bhIncomplete")}</FieldError> : null}
    </Field>
  );
}
