"use client";
import * as React from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api, errorMessage } from "@/lib/api";
import { useApp } from "@/lib/store";
import { useI18n } from "@/lib/i18n";
import type { AgentDTO, AgentPurpose } from "@/lib/types";
import { toast } from "sonner";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { SectionCard, Spinner, destructiveDialogAction } from "@/components/shared/ui-bits";
import { Trash2 } from "lucide-react";

/* ─────────────────────────── Settings tab ─────────────────────────── */

/** Last-saved snapshot of the settings draft — the dirty flag compares against it. */
type SetBaseline = {
  name: string;
  description: string;
  purpose: AgentPurpose;
  limitRaw: string;
};

function metaBaselineOf(a: AgentDTO): SetBaseline {
  return {
    name: a.name,
    description: a.description ?? "",
    purpose: a.purpose,
    limitRaw: a.usageLimitMessages != null ? String(a.usageLimitMessages) : "",
  };
}

export function SettingsTab({ agent, canManage, canDelete, invalidate, onDirtyChange }: { agent: AgentDTO; canManage: boolean; canDelete: boolean; invalidate: () => void; onDirtyChange?: (dirty: boolean) => void }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const navigate = useApp((s) => s.navigate);

  const [name, setName] = React.useState(agent.name);
  const [description, setDescription] = React.useState(agent.description ?? "");
  const [purpose, setPurpose] = React.useState<AgentPurpose>(agent.purpose);
  const [limitRaw, setLimitRaw] = React.useState(agent.usageLimitMessages != null ? String(agent.usageLimitMessages) : "");
  const [limitError, setLimitError] = React.useState(false);
  const [baseline, setBaseline] = React.useState<SetBaseline>(() => metaBaselineOf(agent));

  const seededMetaRef = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (seededMetaRef.current === agent.id) return;
    seededMetaRef.current = agent.id;
    setBaseline(metaBaselineOf(agent));
    setName(agent.name);
    setDescription(agent.description ?? "");
    setPurpose(agent.purpose);
    setLimitRaw(agent.usageLimitMessages != null ? String(agent.usageLimitMessages) : "");
  // eslint-disable-next-line react-hooks/exhaustive-deps -- field-scoped by design: `agent` gets a new object identity on every background refetch; depending on it wholesale would clobber in-progress draft edits; re-sync only on field change
  }, [agent.id, agent.name, agent.description, agent.purpose, agent.usageLimitMessages]);

  const saveMut = useMutation({
    mutationFn: () =>
      api.agents.update(agent.id, {
        name: name.trim(),
        description: description.trim() || null,
        purpose,
        // null explicitly clears the limit — sending undefined would leave the
        // stored value untouched (the API PATCH ignores missing fields).
        usageLimitMessages: limitRaw.trim() === "" ? null : Math.floor(Number(limitRaw)),
      }),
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
    limitRaw !== baseline.limitRaw;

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
    setLimitError(false);
    setBaseline({ name, description, purpose, limitRaw });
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
        <fieldset disabled={!canManage} className="flex flex-col gap-4 disabled:opacity-70">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="set-name">{t("agents.setName")}</Label>
              <Input id="set-name" value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label>{t("agents.setPurpose")}</Label>
              <Select value={purpose} onValueChange={(v) => setPurpose(v as AgentPurpose)}>
                <SelectTrigger aria-label={t("agents.setPurpose")}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="SUPPORT">{t("agents.purposeSUPPORT")}</SelectItem>
                  <SelectItem value="SALES">{t("agents.purposeSALES")}</SelectItem>
                  <SelectItem value="APPOINTMENTS">{t("agents.purposeAPPOINTMENTS")}</SelectItem>
                  <SelectItem value="GENERAL">{t("agents.purposeGENERAL")}</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="set-desc">{t("agents.setDesc")}</Label>
            <Textarea id="set-desc" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} placeholder={t("agents.bizDescPh")} className="scroll-slim" />
          </div>
          <div className="flex flex-col gap-1.5 sm:max-w-xs">
            <Label htmlFor="set-limit">{t("agents.setUsageLimit")}</Label>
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
            />
            {limitError ? (
              <p className="text-xs text-destructive" role="alert">{t("agents.usageLimitInvalid")}</p>
            ) : (
              <p className="text-xs text-muted-foreground">{t("agents.setUsageLimitHint")}</p>
            )}
          </div>
          <Button onClick={save} disabled={!canManage || saveMut.isPending || !name.trim()}>
            {saveMut.isPending ? <Spinner /> : null}
            {t("common.save")}
          </Button>
        </fieldset>
      </SectionCard>

      {/* ADMIN-only: the server rejects DELETE for AGENT_MANAGER, so the zone
          is hidden entirely below ADMIN rather than rendered disabled. */}
      {canDelete ? (
      <section className="rounded-xl border border-destructive/30 bg-destructive/10 p-4" aria-label={t("agents.dangerTitle")}>
        <h2 className="text-sm font-bold text-destructive">{t("agents.dangerTitle")}</h2>
        <p className="mt-1 max-w-xl text-xs leading-relaxed text-muted-foreground">{t("agents.dangerDesc")}</p>
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button variant="destructive" size="sm" className="mt-3" disabled={!canManage || removeMut.isPending}>
              {removeMut.isPending ? <Spinner /> : <Trash2 className="size-4" aria-hidden />}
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
