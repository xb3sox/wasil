"use client";
/* ─────────────────────────── Integrations ───────────────────────────
   Wave P23 visual pass: the tab adopts the integrations-4 grammar — a
   tab heading + lead beside a masked "card field" of scattered rounded
   tiles (pure decoration, token-mapped; the three real tiles stand for
   the tab's actual surfaces: API keys, webhooks, automation targets) —
   while every functional element (queries, mutations, dialogs, secrets,
   optimistic updates) is carried over verbatim from the previous tab.
   Rows became rounded cards (gap, not hairlines) so the field's language
   carries into the content. */

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle, Copy, Globe, KeyRound, Pencil, Trash2, Webhook, X, Zap,
} from "lucide-react";
import type { ApiKeyDTO, WebhookEndpointDTO, WebhookEvent } from "@/lib/types";
import { WEBHOOK_EVENTS } from "@/lib/types";
import { api, errorMessage } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { fmtDate, fmtNumber, fmtRelative } from "@/lib/format";
import { cn } from "@/lib/utils";
import { EmptyState, SectionCard, destructiveDialogAction, Spinner, ErrRetry } from "@/components/shared/ui-bits";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";

// Webhook event → i18n label (strings live in the core dict).
const EVENT_LABEL: Record<string, string> = {
  "lead.created": "integrations.eventLead",
  "conversation.escalated": "integrations.eventEscalation",
  "appointment.created": "integrations.eventAppointment",
};

// A secret that is only ever shown once (API key / webhook signing secret):
// highlighted box, LTR + break-all, one-tap copy, dismiss to acknowledge.
function SecretOnceBox({ value, hint, onDismiss }: { value: string; hint: string; onDismiss: () => void }) {
  const { t } = useI18n();
  return (
    <div className="rounded-lg border border-primary/30 bg-primary/10 p-3">
      <div className="flex items-center gap-2">
        <code dir="ltr" className="min-w-0 flex-1 break-all text-start font-mono text-xs leading-relaxed">
          {value}
        </code>
        <Button
          variant="outline"
          size="icon"
          className="size-11 sm:size-9"
          aria-label={t("common.copy")}
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(value);
              toast.success(t("common.success"), { description: t("common.copied") });
            } catch {
              toast.error(t("common.error"), { description: t("agents.clipboardFail") });
            }
          }}
        >
          <Copy aria-hidden />
        </Button>
        <Button variant="ghost" size="icon" className="size-11 sm:size-9" aria-label={t("common.close")} onClick={onDismiss}>
          <X aria-hidden />
        </Button>
      </div>
      <p className="mt-2 flex items-center gap-1.5 text-xs font-medium text-primary">
        <AlertTriangle className="size-3.5 shrink-0" aria-hidden />
        {hint}
      </p>
    </div>
  );
}

/* Decorative "card field" — the integrations-4 visual language (scattered
   rounded tiles drifting past a masked frame), re-authored on tokens: real
   tiles are border + bg-card with a primary-tinted icon; empty tiles are
   quiet bg-muted slabs at scattered offsets. Purely decorative (aria-hidden)
   — the functional cards below own every action. The mask fades both edges
   symmetrically, so the strip reads identically in RTL and LTR, and the
   w-max row overflows/clips evenly on narrow frames. */
function CardField() {
  return (
    <div
      aria-hidden
      className="flex h-28 justify-center overflow-hidden [mask-image:linear-gradient(to_right,transparent,black_16%,black_84%,transparent)]"
    >
      <div className="flex w-max items-center gap-3.5">
        <span className="size-10 translate-y-2.5 rounded-xl bg-muted/60" />
        <span className="flex size-14 -translate-y-2 items-center justify-center rounded-xl border bg-card text-primary">
          <KeyRound className="size-5" />
        </span>
        <span className="size-9 -translate-y-3 rounded-lg bg-muted/60" />
        <span className="flex size-16 translate-y-1.5 items-center justify-center rounded-xl border bg-card text-primary">
          <Webhook className="size-6" />
        </span>
        <span className="size-12 translate-y-3 rounded-xl bg-muted/50" />
        <span className="flex size-13 items-center justify-center rounded-xl border bg-card text-primary">
          <Zap className="size-4.5" />
        </span>
        <span className="size-10 -translate-y-1 rounded-lg bg-muted/60" />
        <span className="flex size-14 -translate-y-2.5 items-center justify-center rounded-xl border bg-card text-primary">
          <Globe className="size-5" />
        </span>
        <span className="size-11 translate-y-2 rounded-xl bg-muted/50" />
      </div>
    </div>
  );
}

export function IntegrationsTab() {
  const { t, lang } = useI18n();
  const qc = useQueryClient();

  const keysQ = useQuery({ queryKey: ["apiKeys"], queryFn: () => api.apiKeys.list() });
  const webhooksQ = useQuery({ queryKey: ["webhooks"], queryFn: () => api.webhooks.list() });

  /* API keys */
  const [keyName, setKeyName] = useState("");
  // Empty-name submit attempt → inline FieldError (the button stays enabled so
  // Enter can reach the form and reveal why nothing happened).
  const [keyNameError, setKeyNameError] = useState(false);
  const [keySecret, setKeySecret] = useState<string | null>(null);

  const createKey = useMutation({
    mutationFn: () => api.apiKeys.create(keyName.trim()),
    onSuccess: (res) => {
      setKeySecret(res.secret);
      setKeyName("");
      setKeyNameError(false);
      qc.invalidateQueries({ queryKey: ["apiKeys"] });
    },
    onError: (err) => toast.error(t("common.error"), { description: errorMessage(err) }),
  });

  const revokeKey = useMutation({
    mutationFn: (id: string) => api.apiKeys.revoke(id),
    // Optimistic-ish: dim the card immediately; rollback + refetch on failure.
    onMutate: async (id) => {
      await qc.cancelQueries({ queryKey: ["apiKeys"] });
      const prev = qc.getQueryData<{ keys: ApiKeyDTO[] }>(["apiKeys"]);
      qc.setQueryData<{ keys: ApiKeyDTO[] }>(["apiKeys"], (old) =>
        old ? { keys: old.keys.map((k) => (k.id === id ? { ...k, revokedAt: k.revokedAt ?? new Date().toISOString() } : k)) } : old,
      );
      return { prev };
    },
    onError: (err, _id, ctx) => {
      if (ctx?.prev) qc.setQueryData(["apiKeys"], ctx.prev);
      toast.error(t("common.error"), { description: errorMessage(err) });
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ["apiKeys"] }),
  });

  /* Webhooks */
  const [whOpen, setWhOpen] = useState(false);
  const [whUrl, setWhUrl] = useState("");
  const [whDesc, setWhDesc] = useState("");
  const [whEvents, setWhEvents] = useState<WebhookEvent[]>([...WEBHOOK_EVENTS]);
  const [whSecret, setWhSecret] = useState<string | null>(null);

  const closeWh = (open: boolean) => {
    setWhOpen(open);
    // Reset on EVERY close so reopening never shows stale input.
    if (!open) {
      setWhUrl("");
      setWhDesc("");
      setWhEvents([...WEBHOOK_EVENTS]);
    }
  };
  // The dialog input is dir=ltr type=url but not inside a <form>, so gate the
  // create button on a real http(s) shape + at least one subscribed event.
  const whUrlOk = /^https?:\/\/\S+\.\S+/.test(whUrl.trim());

  const createWebhook = useMutation({
    mutationFn: () => api.webhooks.create({ url: whUrl.trim(), events: whEvents, description: whDesc.trim() || undefined }),
    onSuccess: (res) => {
      setWhSecret(res.secret);
      closeWh(false);
      qc.invalidateQueries({ queryKey: ["webhooks"] });
    },
    onError: (err) => toast.error(t("common.error"), { description: errorMessage(err) }),
  });

  const toggleWebhook = useMutation({
    mutationFn: ({ id, active }: { id: string; active: boolean }) => api.webhooks.update(id, { active }),
    // Optimistic-ish: flip the switch instantly; rollback + refetch on failure.
    onMutate: async ({ id, active }) => {
      await qc.cancelQueries({ queryKey: ["webhooks"] });
      const prev = qc.getQueryData<{ webhooks: WebhookEndpointDTO[] }>(["webhooks"]);
      qc.setQueryData<{ webhooks: WebhookEndpointDTO[] }>(["webhooks"], (old) =>
        old ? { webhooks: old.webhooks.map((w) => (w.id === id ? { ...w, active } : w)) } : old,
      );
      return { prev };
    },
    onError: (err, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(["webhooks"], ctx.prev);
      toast.error(t("common.error"), { description: errorMessage(err) });
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ["webhooks"] }),
  });

  /* Webhook editing — PATCH url/events/description without delete + re-create
     (which would rotate the signing secret). Fields re-seeded on open. */
  const [whEdit, setWhEdit] = useState<WebhookEndpointDTO | null>(null);
  const [whEditUrl, setWhEditUrl] = useState("");
  const [whEditDesc, setWhEditDesc] = useState("");
  const [whEditEvents, setWhEditEvents] = useState<WebhookEvent[]>([]);
  const whEditUrlOk = /^https?:\/\/\S+\.\S+/.test(whEditUrl.trim());

  const openEditWebhook = (w: WebhookEndpointDTO) => {
    setWhEdit(w);
    setWhEditUrl(w.url);
    setWhEditDesc(w.description ?? "");
    // Re-narrow through the WEBHOOK_EVENTS union — the DTO carries string[].
    setWhEditEvents(w.events.filter((ev): ev is WebhookEvent => (WEBHOOK_EVENTS as readonly string[]).includes(ev)));
  };

  const editWebhook = useMutation({
    mutationFn: () =>
      api.webhooks.update(whEdit!.id, {
        url: whEditUrl.trim(),
        events: whEditEvents,
        description: whEditDesc.trim() || undefined,
      }),
    onSuccess: () => {
      setWhEdit(null);
      qc.invalidateQueries({ queryKey: ["webhooks"] });
      toast.success(t("common.success"));
    },
    onError: (err) => toast.error(t("common.error"), { description: errorMessage(err) }),
  });

  const testWebhook = useMutation({
    mutationFn: (id: string) => api.webhooks.test(id),
    onSuccess: (res) => {
      if (res.ok) {
        toast.success(t("st.webhookTestOk"), { description: `HTTP ${fmtNumber(res.status, lang)}` });
      } else {
        toast.error(t("st.webhookTestFail"), { description: `HTTP ${fmtNumber(res.status, lang)}` });
      }
      qc.invalidateQueries({ queryKey: ["webhooks"] });
    },
    // 5xx from the endpoint (e.g. 502) arrives as an ApiError with an Arabic
    // message — surface it verbatim via errorMessage().
    onError: (err) =>
      toast.error(t("st.webhookTestFail"), { description: errorMessage(err) }),
  });

  const removeWebhook = useMutation({
    mutationFn: (id: string) => api.webhooks.remove(id),
    onSuccess: () => {
      toast.success(t("common.success"), { description: t("settingsfix.webhookDeleted") });
      qc.invalidateQueries({ queryKey: ["webhooks"] });
    },
    onError: (err) => toast.error(t("common.error"), { description: errorMessage(err) }),
  });

  return (
    <div className="flex flex-col gap-6">
      {/* Tab head — the integrations-4 grammar: heading + lead beside the
          masked card field. The functional cards keep their own
          integrations.* titles from the core dict below. */}
      <div className="grid items-center gap-5 lg:grid-cols-[minmax(0,24rem)_1fr]">
        <div>
          <h3 className="text-lg font-bold tracking-tight rtl:tracking-normal">{t("settingsfix.intHeading")}</h3>
          <p className={cn("mt-2 text-sm text-muted-foreground", lang === "ar" ? "leading-loose" : "leading-relaxed")}>
            {t("settingsfix.intLead")}
          </p>
        </div>
        <CardField />
      </div>

      {/* API keys */}
      <SectionCard title={t("integrations.apiKeysTitle")} subtitle={t("integrations.apiKeysSub")}>
        <div className="flex flex-col gap-4">
          <form
            className="flex flex-col gap-2 sm:flex-row sm:items-end"
            onSubmit={(e) => {
              e.preventDefault();
              if (createKey.isPending) return;
              if (!keyName.trim()) {
                setKeyNameError(true);
                return;
              }
              setKeyNameError(false);
              createKey.mutate();
            }}
          >
            <Field data-invalid={keyNameError} className="flex-1">
              <FieldLabel htmlFor="apikey-name">{t("integrations.keyName")}</FieldLabel>
              <Input
                id="apikey-name"
                value={keyName}
                onChange={(e) => {
                  setKeyName(e.target.value);
                  if (keyNameError) setKeyNameError(false);
                }}
                placeholder={t("integrations.keyNamePh")}
                maxLength={80}
                autoComplete="off"
                aria-invalid={keyNameError || undefined}
                aria-describedby={keyNameError ? "apikey-name-error" : undefined}
              />
              {keyNameError ? (
                <FieldError id="apikey-name-error">{t("settingsfix.nameRequired")}</FieldError>
              ) : null}
            </Field>
            <Button type="submit" disabled={createKey.isPending}>
              {createKey.isPending ? <Spinner /> : <KeyRound aria-hidden />}
              {t("integrations.createKey")}
            </Button>
          </form>

          {keySecret ? (
            <SecretOnceBox value={keySecret} hint={t("integrations.secretOnce")} onDismiss={() => setKeySecret(null)} />
          ) : null}

          {keysQ.isLoading ? (
            <div className="grid gap-2.5 sm:grid-cols-2">
              {Array.from({ length: 2 }).map((_, i) => (
                <div key={i} className="flex flex-col gap-2 rounded-xl border bg-background p-3.5">
                  <Skeleton className="h-4 w-40" />
                  <Skeleton className="h-3 w-32" />
                </div>
              ))}
            </div>
          ) : keysQ.isError ? (
            // DS-03 rule: query-level failure renders the shared ErrRetry.
            <ErrRetry onRetry={() => keysQ.refetch()} errorMessage={errorMessage(keysQ.error)} className="py-6" />
          ) : !keysQ.data?.keys.length ? (
            <EmptyState compact icon={KeyRound} title={t("integrations.noKeys")} />
          ) : (
            /* API keys as scattered rounded cards (Wave P23): the former
               divide-y ItemGroup became a 2-col card grid — each key is a
               self-contained bg-background tile carrying its own status,
               meta, and revoke confirm. The revoked card keeps its dimmed
               opacity treatment. */
            <div className="grid items-start gap-2.5 sm:grid-cols-2">
              {keysQ.data.keys.map((k) => {
                const revoked = !!k.revokedAt;
                return (
                  <div
                    key={k.id}
                    className={cn(
                      "flex flex-col gap-3 rounded-xl border bg-background p-3.5",
                      revoked && "opacity-60",
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold" dir="auto">{k.name}</p>
                        <p dir="ltr" className="mt-0.5 text-start font-mono text-xs text-muted-foreground">
                          {k.prefix}
                          {/* mask dots are decorative */}
                          <span aria-hidden>••••••••</span>
                        </p>
                      </div>
                      {revoked ? (
                        <Badge variant="outline" className="text-muted-foreground">
                          {t("integrations.revoked")}
                        </Badge>
                      ) : (
                        <Badge variant="success">{t("integrations.active")}</Badge>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs text-muted-foreground">
                        {fmtDate(k.createdAt, lang)}
                        {" · "}
                        {k.lastUsedAt ? `${t("integrations.lastUsed")} ${fmtRelative(k.lastUsedAt, lang)}` : t("integrations.neverUsed")}
                      </p>
                      {!revoked ? (
                        <AlertDialog>
                          <AlertDialogTrigger asChild>
                            <Button
                              variant="ghost"
                              size="sm"
                              className="text-muted-foreground hover:text-destructive"
                            >
                              <X aria-hidden />
                              {t("integrations.revoke")}
                            </Button>
                          </AlertDialogTrigger>
                          <AlertDialogContent>
                            <AlertDialogHeader>
                              <AlertDialogTitle>{t("integrations.revoke")}</AlertDialogTitle>
                              <AlertDialogDescription>{k.name}</AlertDialogDescription>
                            </AlertDialogHeader>
                            <AlertDialogFooter>
                              <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
                              <AlertDialogAction
                                className={destructiveDialogAction}
                                disabled={revokeKey.isPending}
                                onClick={() => revokeKey.mutate(k.id)}
                              >
                                {revokeKey.isPending ? <Spinner /> : null}
                                {t("common.confirm")}
                              </AlertDialogAction>
                            </AlertDialogFooter>
                          </AlertDialogContent>
                        </AlertDialog>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </SectionCard>

      {/* Webhooks */}
      <SectionCard
        title={t("integrations.webhooksTitle")}
        subtitle={t("integrations.webhooksSub")}
        actions={
          <Dialog open={whOpen} onOpenChange={closeWh}>
            <DialogTrigger asChild>
              <Button size="sm" className="min-h-11 sm:min-h-8">
                <Webhook aria-hidden />
                {t("integrations.addWebhook")}
              </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-md">
              <DialogHeader>
                <DialogTitle>{t("integrations.addWebhook")}</DialogTitle>
                <DialogDescription>{t("integrations.webhooksSub")}</DialogDescription>
              </DialogHeader>
              {/* Form so Enter submits — the create button alone ignored it. */}
              <form
                className="flex flex-col gap-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!whUrlOk || whEvents.length === 0 || createWebhook.isPending) return;
                  createWebhook.mutate();
                }}
              >
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="wh-url">{t("integrations.webhookUrl")}</Label>
                  <Input
                    id="wh-url"
                    dir="ltr"
                    type="url"
                    value={whUrl}
                    onChange={(e) => setWhUrl(e.target.value)}
                    placeholder="https://hooks.zapier.com/…"
                    className="text-start"
                    aria-invalid={whUrl.length > 0 && !whUrlOk ? true : undefined}
                    aria-describedby={whUrl.length > 0 && !whUrlOk ? "wh-url-hint" : undefined}
                  />
                  {/* Live validation hints — the disabled submit used to be the
                      only signal, with no reason shown (team-tab pattern). */}
                  {whUrl.length > 0 && !whUrlOk ? (
                    <p id="wh-url-hint" className="text-xs text-destructive">
                      {t("integrations.urlInvalid")}
                    </p>
                  ) : null}
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label id="wh-events-label">
                    {t("integrations.events")}
                  </Label>
                  {whEvents.length === 0 ? (
                    <p id="wh-events-hint" className="text-xs text-destructive" aria-live="polite">
                      {t("integrations.noEvents")}
                    </p>
                  ) : null}
                  <div role="group" aria-labelledby="wh-events-label" className="grid gap-2">
                    {WEBHOOK_EVENTS.map((ev) => (
                      <div key={ev} className="flex items-center gap-2">
                        <Checkbox
                          id={`wh-ev-${ev}`}
                          checked={whEvents.includes(ev)}
                          onCheckedChange={() =>
                            setWhEvents((cur) => (cur.includes(ev) ? cur.filter((e) => e !== ev) : [...cur, ev]))
                          }
                        />
                        <Label htmlFor={`wh-ev-${ev}`} className="font-normal">
                          {t(EVENT_LABEL[ev])}
                        </Label>
                      </div>
                    ))}
                  </div>
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="wh-desc">{t("integrations.webhookDesc")}</Label>
                  <Input id="wh-desc" value={whDesc} onChange={(e) => setWhDesc(e.target.value)} maxLength={200} />
                </div>
                <DialogFooter>
                  <Button type="button" variant="outline" onClick={() => closeWh(false)}>
                    {t("common.cancel")}
                  </Button>
                  <Button
                    type="submit"
                    disabled={createWebhook.isPending || !whUrlOk || whEvents.length === 0}
                  >
                    {createWebhook.isPending ? <Spinner aria-hidden /> : null}
                    {t("common.create")}
                  </Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>
        }
      >
        <div className="flex flex-col gap-4">
          {whSecret ? (
            <SecretOnceBox value={whSecret} hint={t("integrations.secretOnceWebhook")} onDismiss={() => setWhSecret(null)} />
          ) : null}

          {webhooksQ.isLoading ? (
            <div className="flex flex-col gap-3">
              {Array.from({ length: 2 }).map((_, i) => (
                <Skeleton key={i} className="h-10 w-full" />
              ))}
            </div>
          ) : webhooksQ.isError ? (
            // DS-03 rule: query-level failure renders the shared ErrRetry.
            <ErrRetry onRetry={() => webhooksQ.refetch()} errorMessage={errorMessage(webhooksQ.error)} className="py-6" />
          ) : !webhooksQ.data?.webhooks.length ? (
            <EmptyState compact icon={Webhook} title={t("integrations.noWebhooks")} />
          ) : (
            /* Webhooks as rounded cards (Wave P23): identity + status on the
               card's top row, actions pinned to a hairline footer — the same
               3 clusters the old 3-col grid carried, in the tab's card
               language. */
            <div className="flex flex-col gap-2.5">
              {webhooksQ.data.webhooks.map((w) => (
                <div key={w.id} className="flex flex-col gap-3 rounded-xl border bg-background p-4">
                  <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between lg:gap-6">
                    <div className="min-w-0 lg:max-w-md">
                      <div dir="ltr" className="truncate text-start font-mono text-xs">
                        {w.url}
                      </div>
                      {w.description ? <div className="mt-0.5 truncate text-xs text-muted-foreground">{w.description}</div> : null}
                      <div className="mt-1.5 flex flex-wrap gap-1">
                        {w.events.map((ev) => (
                          <Badge key={ev} variant="secondary" className="px-1.5 py-0 text-3xs">
                            {t(EVENT_LABEL[ev] ?? ev)}
                          </Badge>
                        ))}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted-foreground">
                      <div className="flex items-center gap-2">
                        <Switch
                          id={`wh-active-${w.id}`}
                          checked={w.active}
                          onCheckedChange={(v) => toggleWebhook.mutate({ id: w.id, active: v })}
                          aria-label={`${w.active ? t("integrations.active") : t("integrations.inactive")} — ${w.url}`}
                        />
                        {/* Active state badge beside the switch — the text label
                            was the only signal and scrolled off on narrow rows. */}
                        <Badge variant={w.active ? "success" : "secondary"} className="px-1.5 py-0 text-3xs">
                          {w.active ? t("integrations.active") : t("integrations.inactive")}
                        </Badge>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span>{t("integrations.lastStatus")}:</span>
                        {w.lastStatus != null ? (
                          <span
                            className={cn("size-2 rounded-full", w.lastStatus >= 200 && w.lastStatus < 300 ? "bg-success" : "bg-destructive")}
                            aria-hidden
                          />
                        ) : (
                          <span className="size-2 rounded-full bg-muted-foreground/40" aria-hidden />
                        )}
                        <span dir="ltr" className="tabular-nums">{w.lastStatus ?? "—"}</span>
                        {w.lastDeliveryAt ? <span className="tabular-nums">· {fmtRelative(w.lastDeliveryAt, lang)}</span> : null}
                        {w.failCount > 0 ? <span className="tabular-nums text-destructive">{w.failCount}</span> : null}
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1 border-t border-border/70 pt-3 lg:justify-end">
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-11 text-muted-foreground hover:text-foreground sm:size-9"
                      onClick={() => openEditWebhook(w)}
                      aria-label={t("integrations.editWebhook")}
                    >
                      <Pencil aria-hidden />
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={testWebhook.isPending && testWebhook.variables !== w.id}
                      onClick={() => testWebhook.mutate(w.id)}
                      aria-label={t("st.webhookTest")}
                    >
                      {testWebhook.isPending && testWebhook.variables === w.id ? (
                        <Spinner className="size-3.5" />
                      ) : (
                        <Zap aria-hidden />
                      )}
                      {t("integrations.test")}
                    </Button>
                    <AlertDialog>
                      <AlertDialogTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="size-11 text-muted-foreground hover:text-destructive sm:size-9"
                          aria-label={t("integrations.deleteWebhook")}
                        >
                          <Trash2 aria-hidden />
                        </Button>
                      </AlertDialogTrigger>
                      <AlertDialogContent>
                        <AlertDialogHeader>
                          <AlertDialogTitle>{t("integrations.deleteWebhook")}</AlertDialogTitle>
                          <AlertDialogDescription asChild>
                            <span dir="ltr" className="block break-all text-start font-mono text-xs">
                              {w.url}
                            </span>
                          </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
                          <AlertDialogAction
                            className={destructiveDialogAction}
                            disabled={removeWebhook.isPending}
                            onClick={() => removeWebhook.mutate(w.id)}
                          >
                            {removeWebhook.isPending ? <Spinner /> : null}
                            {t("common.confirm")}
                          </AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </SectionCard>

      {/* Edit-webhook dialog — one instance, opened per row via openEditWebhook().
          Same field set as create; the signing secret is NOT rotated by edits. */}
      <Dialog open={!!whEdit} onOpenChange={(o) => { if (!o) setWhEdit(null); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t("integrations.editWebhook")}</DialogTitle>
            <DialogDescription asChild>
              <span dir="ltr" className="block break-all text-start font-mono text-xs">
                {whEdit?.url}
              </span>
            </DialogDescription>
          </DialogHeader>
          <form
            className="flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (!whEditUrlOk || whEditEvents.length === 0 || editWebhook.isPending) return;
              editWebhook.mutate();
            }}
          >
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="wh-edit-url">{t("integrations.webhookUrl")}</Label>
              <Input
                id="wh-edit-url"
                dir="ltr"
                type="url"
                value={whEditUrl}
                onChange={(e) => setWhEditUrl(e.target.value)}
                placeholder="https://hooks.zapier.com/…"
                className="text-start"
                aria-invalid={whEditUrl.length > 0 && !whEditUrlOk ? true : undefined}
                aria-describedby={whEditUrl.length > 0 && !whEditUrlOk ? "wh-edit-url-hint" : undefined}
              />
              {whEditUrl.length > 0 && !whEditUrlOk ? (
                <p id="wh-edit-url-hint" className="text-xs text-destructive">
                  {t("integrations.urlInvalid")}
                </p>
              ) : null}
            </div>
            <div className="flex flex-col gap-1.5">
              <Label id="wh-edit-events-label">{t("integrations.events")}</Label>
              {whEditEvents.length === 0 ? (
                <p id="wh-edit-events-hint" className="text-xs text-destructive" aria-live="polite">
                  {t("integrations.noEvents")}
                </p>
              ) : null}
              <div role="group" aria-labelledby="wh-edit-events-label" className="grid gap-2">
                {WEBHOOK_EVENTS.map((ev) => (
                  <div key={ev} className="flex items-center gap-2">
                    <Checkbox
                      id={`wh-edit-ev-${ev}`}
                      checked={whEditEvents.includes(ev)}
                      onCheckedChange={() =>
                        setWhEditEvents((cur) => (cur.includes(ev) ? cur.filter((x) => x !== ev) : [...cur, ev]))
                      }
                    />
                    <Label htmlFor={`wh-edit-ev-${ev}`} className="font-normal">
                      {t(EVENT_LABEL[ev])}
                    </Label>
                  </div>
                ))}
              </div>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="wh-edit-desc">{t("integrations.webhookDesc")}</Label>
              <Input id="wh-edit-desc" value={whEditDesc} onChange={(e) => setWhEditDesc(e.target.value)} maxLength={200} />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setWhEdit(null)}>
                {t("common.cancel")}
              </Button>
              <Button
                type="submit"
                disabled={editWebhook.isPending || !whEditUrlOk || whEditEvents.length === 0}
              >
                {editWebhook.isPending ? <Spinner aria-hidden /> : null}
                {t("common.save")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
