"use client";
// Channels — website widget (snippet, copy, live preview) + WhatsApp Business
// (connect, simulator, disconnect) + Email support (env-gated webhook card, C4-a).
import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { UseQueryResult } from "@tanstack/react-query";
import { Bot, Copy, FlaskConical, Globe, MessageCircle, MonitorPlay, Send } from "lucide-react";
import type { AgentDTO, ChannelDTO } from "@/lib/types";
import { api, errorMessage } from "@/lib/api";
import { can, useApp } from "@/lib/store";
import { useI18n } from "@/lib/i18n";
import { fmtNumber } from "@/lib/format";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PageHeader, SectionCard, EmptyState, StatusBadge, destructiveDialogAction, Spinner, ErrRetry } from "@/components/shared/ui-bits";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { toast } from "sonner";

/** Tooltip-gated affordance (billing-view pattern): below ADMIN the action
 *  renders disabled inside a tabIndex={-1} span with an explanatory tooltip —
 *  disabled buttons drop pointer events, so the span carries them. */
function RoleGated({ allowed, tooltip, children }: { allowed: boolean; tooltip: string; children: ReactNode }) {
  if (allowed) return <>{children}</>;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span tabIndex={-1} className="inline-block rounded-md">
          {children}
        </span>
      </TooltipTrigger>
      <TooltipContent>{tooltip}</TooltipContent>
    </Tooltip>
  );
}

export function ChannelsView() {
  const { t } = useI18n();
  const activeRole = useApp((s) => s.activeRole);
  // Channel wiring is ADMIN+ (the connect/simulate/disconnect endpoints
  // enforce it server-side) — below ADMIN the actions render disabled + tooltip.
  const canAdmin = can(activeRole, "ADMIN");

  const agentsQ = useQuery({ queryKey: ["agents"], queryFn: () => api.agents.list() });
  const channelsQ = useQuery({ queryKey: ["channels"], queryFn: () => api.channels.list() });

  return (
    <div className="flex flex-col gap-6" data-view="channels">
      <PageHeader title={t("ch.title")} subtitle={t("ch.subtitle")} />

      <div className="grid gap-4 lg:grid-cols-2">
        <WebsiteCard agentsQ={agentsQ} />
        <WhatsappCard canAdmin={canAdmin} channelsQ={channelsQ} />
        <EmailCard />
      </div>
    </div>
  );
}

/**
 * Imperative widget bootstrap — module scope on purpose: the widget script is
 * controlled by window globals (`__wasilWidgetLoaded` / `__wasilWidgetGen`),
 * and the react-hooks immutability rule governs component/hook scopes only.
 * Mirrors the sweep contract of the landing page's PublicDemoWidget.
 */
function sweepPreviewWidget() {
  document.getElementById("wasil-widget-root")?.remove();
  document.head.querySelectorAll("style").forEach((s) => {
    if ((s.textContent ?? "").includes("#wasil-widget-root")) s.remove();
  });
}

function bootPreviewWidget(publicId: string) {
  const w = window as unknown as { __wasilWidgetLoaded?: boolean; __wasilWidgetGen?: number };
  // Reset the load-guard AND bump the generation — otherwise a previously
  // loaded widget.js early-returns and the widget never re-appears.
  w.__wasilWidgetLoaded = false;
  w.__wasilWidgetGen = (w.__wasilWidgetGen || 0) + 1;
  sweepPreviewWidget();
  document.querySelectorAll<HTMLScriptElement>("script[data-agent]").forEach((el) => el.remove());
  const el = document.createElement("script");
  el.src = "/widget.js";
  el.async = true;
  el.setAttribute("data-agent", publicId);
  // Stamp the generation on the script tag: an async script executing AFTER
  // the preview unmounts would otherwise read the already-bumped global at
  // execution time, pass the staleness check and resurrect the launcher on
  // dashboard views (same zombie-launcher race the landing page fixed).
  el.setAttribute("data-gen", String(w.__wasilWidgetGen));
  document.body.appendChild(el);
}

/* ─────────────────────────── Website widget ─────────────────────────── */

function WebsiteCard({ agentsQ }: { agentsQ: UseQueryResult<AgentDTO[], Error> }) {
  const { t, lang } = useI18n();
  const navigate = useApp((s) => s.navigate);
  const qc = useQueryClient();
  const [selectedId, setSelectedId] = useState("");
  const [origin] = useState(() => (typeof window !== "undefined" ? window.location.origin : ""));
  // Preview re-runs via a tick — script injection and the window-global widget
  // guards may only be touched inside effects.
  const [previewTick, setPreviewTick] = useState(0);
  const previewed = previewTick > 0;

  const eligible = (agentsQ.data ?? []).filter((a) => a.status !== "ARCHIVED");
  const agent = eligible.find((a) => a.id === selectedId) ?? eligible.find((a) => a.status === "ACTIVE") ?? eligible[0];

  const snippet = agent && origin ? `<script src="${origin}/widget.js" data-agent="${agent.publicId}" defer></script>` : "";

  const copySnippet = async () => {
    try {
      await navigator.clipboard.writeText(snippet);
      toast.success(t("common.success"), { description: t("ch.copiedToast") });
    } catch {
      toast.error(t("common.error"));
    }
  };

  const publicId = agent?.publicId ?? "";

  useEffect(() => {
    if (!previewTick || !publicId) return;
    bootPreviewWidget(publicId);
    // Leaving the view (or re-previewing another agent) must never leak the
    // launcher onto other views. widget.js executes asynchronously — it may
    // run AFTER this cleanup, so bump the generation to invalidate it, reset
    // its load-guard, and sweep again on a delay to catch that race.
    const w = window as unknown as { __wasilWidgetLoaded?: boolean; __wasilWidgetGen?: number };
    const sweep = () => {
      sweepPreviewWidget();
      document.querySelectorAll<HTMLScriptElement>("script[data-agent]").forEach((x) => x.remove());
      w.__wasilWidgetLoaded = false;
    };
    let disposed = false;
    const late = window.setTimeout(() => {
      if (disposed) sweep();
    }, 250);
    return () => {
      disposed = true;
      window.clearTimeout(late);
      w.__wasilWidgetGen = (w.__wasilWidgetGen || 0) + 1; // invalidate in-flight widget.js
      sweep();
    };
  }, [previewTick, publicId]);

  const preview = () => {
    if (!agent) return;
    setPreviewTick((n) => n + 1);
    qc.invalidateQueries({ queryKey: ["conversations-recent"] });
  };

  return (
    <SectionCard title={t("ch.website")} subtitle={t("ch.websiteDesc")}>
      {/* Replaces the static "Available" badge — show the real count of
          publishable agents (same query, zero extra cost). */}
      {!agentsQ.isLoading && !agentsQ.isError ? (
        <p className="mb-4 flex items-center gap-1.5 text-xs text-muted-foreground">
          <Globe className="size-3.5" aria-hidden />
          {t("ch.agentsAvailable", { count: fmtNumber(eligible.length, lang) })}
        </p>
      ) : null}

      {agentsQ.isLoading ? (
        <Skeleton className="h-10 w-full rounded-md" />
      ) : agentsQ.isError ? (
        // A failed agents fetch must not masquerade as "no agents yet" —
        // that would send the user to create an agent that already exists.
        <ErrRetry onRetry={() => void agentsQ.refetch()} />
      ) : !eligible.length ? (
        <EmptyState icon={Bot} title={t("ch.noAgents")} action={<Button variant="outline" size="sm" onClick={() => navigate("agents")}>{t("ch.goAgents")}</Button>} />
      ) : (
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="ch-agent">{t("ch.pickAgent")}</Label>
            <Select value={agent?.id ?? ""} onValueChange={setSelectedId}>
              <SelectTrigger id="ch-agent" className="w-full">
                <SelectValue placeholder={t("ch.pickAgent")} />
              </SelectTrigger>
              <SelectContent>
                {eligible.map((a) => (
                  <SelectItem key={a.id} value={a.id}>
                    {a.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {agent ? (
            <>
              {/* dir="ltr" on the wrapper (not just the <pre>): the copy
                  button anchors to `end`, and if the wrapper stays RTL its
                  end is the LEFT edge — the same edge the LTR code starts
                  on, so the icon overlapped the first characters. */}
              <div className="relative" dir="ltr">
                {/* tabIndex={0}: the snippet scrolls horizontally — a keyboard
                    user must be able to focus the region to scroll it
                    (axe scrollable-region-focusable). */}
                <pre
                  tabIndex={0}
                  aria-label={t("ch.snippetAria")}
                  className="scroll-slim overflow-x-auto rounded-lg bg-muted p-3 pe-14 text-start text-xs leading-relaxed focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
                >
                  <code>{snippet || "…"}</code>
                </pre>
                <Button
                  variant="ghost"
                  size="icon"
                  // 44px on touch, compact on pointer devices — icons sit in
                  // dense UIs but must stay tappable on mobile.
                  className="absolute end-1.5 top-1.5 size-11 text-muted-foreground hover:text-foreground sm:size-9"
                  aria-label={t("ch.copyCode")}
                  disabled={!snippet}
                  onClick={copySnippet}
                >
                  <Copy aria-hidden />
                </Button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Button onClick={preview} disabled={!agent}>
                  <MonitorPlay aria-hidden />
                  {t("ch.preview")}
                </Button>
              </div>
              {previewed ? (
                <p className="text-xs text-muted-foreground">{t("ch.previewHint")}</p>
              ) : null}

              <p className="text-xs text-muted-foreground">{t("ch.configNote")}</p>
            </>
          ) : null}
        </div>
      )}
    </SectionCard>
  );
}

/* ─────────────────────────── Email support (C4-a) ─────────────────────────── */

/**
 * The Email channel is ENV-WIRED, not row-wired: there is no connect form
 * because there is nothing per-org to store yet — the operator sets
 * EMAIL_WEBHOOK_SECRET (inbound) + RESEND_API_KEY (outbound) and points their
 * inbound-email provider at the webhook URL. The card therefore derives its
 * state from the public /api/config booleans (server-side env truth — the
 * secret itself never reaches the client) and shows the honest trinity:
 *   connected            — secret + provider both set;
 *   awaiting provider    — inbound live, outbound sandbox-mocked;
 *   disconnected         — secret unset: the webhook refuses everything
 *                          (404 in prod) until the setup steps are done.
 */
function EmailCard() {
  const { t } = useI18n();
  const [origin] = useState(() => (typeof window !== "undefined" ? window.location.origin : ""));
  // Same one-shot config fetch the overview uses for demoMode (staleTime:
  // Infinity — env wiring changes only on redeploy).
  const config = useQuery({ queryKey: ["config"], queryFn: () => api.config(), staleTime: Infinity });
  const status = config.data?.emailChannel;

  const webhookUrl = origin ? `${origin}/api/webhooks/email` : "";
  const copyUrl = async () => {
    try {
      await navigator.clipboard.writeText(webhookUrl);
      toast.success(t("common.success"), { description: t("ch.copiedToast") });
    } catch {
      toast.error(t("common.error"));
    }
  };

  const connected = status?.webhookConfigured && status?.providerConfigured;
  const inboundOnly = status?.webhookConfigured && !status?.providerConfigured;

  return (
    <SectionCard title={t("ch.email")} subtitle={t("ch.emailDesc")}>
      <div className="flex flex-col gap-4">
        {/* Status row — honest trinity (see component doc). While /api/config
            loads, the row stays absent rather than flashing a wrong state. */}
        {config.isLoading ? (
          <Skeleton className="h-8 w-40 rounded-full" />
        ) : config.isError ? null : connected ? (
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status="CONNECTED" />
          </div>
        ) : inboundOnly ? (
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status="PENDING" label={t("ch.emailPartial")} />
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status="DISCONNECTED" />
          </div>
        )}

        {/* Webhook URL — the one integration datum this channel owns. Same
            copy affordance grammar as the widget snippet block (dir=ltr code
            chip + anchored copy button). */}
        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-medium">{t("ch.emailWebhookUrl")}</span>
          <div className="relative" dir="ltr">
            <pre
              tabIndex={0}
              aria-label={t("ch.emailWebhookAria")}
              className="scroll-slim overflow-x-auto rounded-lg bg-muted p-3 pe-14 text-start text-xs leading-relaxed focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
            >
              <code>{webhookUrl || "…"}</code>
            </pre>
            <Button
              variant="ghost"
              size="icon"
              className="absolute end-1.5 top-1.5 size-11 text-muted-foreground hover:text-foreground sm:size-9"
              aria-label={t("ch.copyCode")}
              disabled={!webhookUrl}
              onClick={copyUrl}
            >
              <Copy aria-hidden />
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">{t("ch.emailWebhookHint")}</p>
        </div>

        {/* Setup steps — shown whenever the channel is not fully connected
            (the secret step stays visible even with outbound live, because
            inbound is the prerequisite that gates everything). */}
        {!config.isLoading && !config.isError && !connected ? (
          <div className="rounded-xl border p-4">
            <h3 className="text-sm font-semibold">{t("ch.emailSetupTitle")}</h3>
            <ol className="mt-2 flex flex-col gap-2 text-xs leading-relaxed text-muted-foreground">
              <li>{t("ch.emailSetup1")}</li>
              <li>{t("ch.emailSetup2")}</li>
              <li>{t("ch.emailSetup3")}</li>
            </ol>
          </div>
        ) : null}

        {/* How it works + routing honesty — always visible (the channel's
            product contract, not just setup noise). */}
        <div className="rounded-xl border p-4">
          <h3 className="text-sm font-semibold">{t("ch.emailHowTitle")}</h3>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{t("ch.emailHow")}</p>
          <p className="mt-2 text-xs leading-relaxed text-muted-foreground">{t("ch.emailRoutingNote")}</p>
        </div>

        {/* Sandbox banner — the WhatsApp card's honesty grammar: outbound is
            provider-gated; without Resend the replies are logged, not sent. */}
        {!config.isLoading && !config.isError && !status?.providerConfigured ? (
          <Alert className="border-dashed">
            <FlaskConical aria-hidden />
            <AlertDescription className="text-xs leading-relaxed">
              {t("ch.emailSandboxBanner")}
            </AlertDescription>
          </Alert>
        ) : null}

        {config.isError ? (
          // DS-03 rule: query-level failure renders the shared ErrRetry.
          <ErrRetry onRetry={() => config.refetch()} errorMessage={errorMessage(config.error)} className="py-6" />
        ) : null}
      </div>
    </SectionCard>
  );
}

/* ─────────────────────────── WhatsApp Business ─────────────────────────── */

function WhatsappCard({ canAdmin, channelsQ }: { canAdmin: boolean; channelsQ: UseQueryResult<ChannelDTO[], Error> }) {
  const { t } = useI18n();
  const navigate = useApp((s) => s.navigate);
  const qc = useQueryClient();

  const [phone, setPhone] = useState("");
  // Inline validation state for the connect form — a submit with a malformed
  // number marks the field (aria-invalid + destructive hint) instead of a
  // toast; any edit to the field clears it.
  const [phoneError, setPhoneError] = useState(false);
  const [displayName, setDisplayName] = useState("");
  // Empty default — the literal "+9665xxxxxxx" used to ship as a real value and
  // surface in the inbox as a contact phone. The example stays visible as a placeholder.
  const [simFrom, setSimFrom] = useState("");
  const [simText, setSimText] = useState("");
  const [lastConversationId, setLastConversationId] = useState<string | null>(null);

  const wa = channelsQ.data?.find((c) => c.channelType === "WHATSAPP");
  const waConfigPhone = wa && typeof wa.config.phone === "string" ? wa.config.phone : "";
  const waConfigName = wa && typeof wa.config.displayName === "string" ? wa.config.displayName : "";
  const disconnected = !wa || wa.status === "DISCONNECTED";

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ["channels"] });
    qc.invalidateQueries({ queryKey: ["onboarding"] });
  };

  const connect = useMutation({
    mutationFn: () => api.channels.connectWhatsapp({ phone, displayName: displayName || undefined }),
    onSuccess: () => {
      toast.success(t("common.success"), { description: t("ch.connectToast") });
      setPhone("");
      setDisplayName("");
      invalidate();
    },
    onError: (err) => toast.error(t("common.error"), { description: errorMessage(err) }),
  });

  const disconnect = useMutation({
    mutationFn: (id: string) => api.channels.disconnect(id),
    onSuccess: () => {
      toast.success(t("common.success"), { description: t("ch.disconnectedToast") });
      invalidate();
    },
    onError: (err) => toast.error(t("common.error"), { description: errorMessage(err) }),
  });

  const simulate = useMutation({
    mutationFn: () => api.channels.simulateInbound({ from: simFrom, text: simText }),
    onSuccess: (res) => {
      toast.success(t("common.success"), { description: t("ch.simToast") });
      setLastConversationId(res.conversationId);
      setSimText("");
      invalidate();
      qc.invalidateQueries({ queryKey: ["conversations-recent"] });
    },
    onError: (err) => toast.error(t("common.error"), { description: errorMessage(err) }),
  });

  const phoneValid = /^\+?\d{9,15}$/.test(phone.replace(/[\s-]/g, ""));
  const simFromValid = /^\+?\d{9,15}$/.test(simFrom.replace(/[\s-]/g, ""));

  return (
    <SectionCard title={t("ch.whatsapp")} subtitle={t("ch.whatsappDesc")}>
      <div className="flex flex-col gap-4">
        {/* Sandbox note — kit Alert (one callout family across the app). */}
        <Alert className="border-dashed">
          <FlaskConical aria-hidden />
          <AlertDescription className="text-xs leading-relaxed">
            {t("ch.sandboxBanner")}
          </AlertDescription>
        </Alert>

        {channelsQ.isLoading ? (
          <Skeleton className="h-24 w-full rounded-lg" />
        ) : channelsQ.isError ? (
          // Query failed: the connect form stays hidden — only the error
          // panel + retry below is shown.
          null
        ) : disconnected ? (
          /* Connect form — a DISCONNECTED badge keeps the status triad
              (Connected / Pending / Disconnected) consistent with the
              connected view below. */
          <>
            {wa && wa.status === "DISCONNECTED" ? (
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge status="DISCONNECTED" />
              </div>
            ) : null}
            <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              // Keyboard path into a gated control — ADMIN+ only, like the
              // disabled submit below (the API enforces this server-side too).
              if (!canAdmin) return;
              if (!phoneValid) {
                setPhoneError(true);
                return;
              }
              setPhoneError(false);
              connect.mutate();
            }}
          >
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="wa-phone">{t("ch.phone")}</Label>
              <Input
                id="wa-phone"
                dir="ltr"
                placeholder={t("ch.phonePh")}
                value={phone}
                onChange={(e) => {
                  setPhone(e.target.value);
                  if (phoneError) setPhoneError(false);
                }}
                inputMode="tel"
                className="text-start"
                aria-invalid={phoneError || undefined}
                aria-describedby={phoneError ? "wa-phone-error" : undefined}
              />
              {/* Live hint while typing an invalid number (team-tab pattern) —
                  the submit handler stays the second gate for the empty case. */}
              {phoneError || (phone.length > 0 && !phoneValid) ? (
                <p id="wa-phone-error" className="text-xs text-destructive">
                  {t("settingsfix.phoneInvalid")}
                </p>
              ) : null}
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="wa-name">{t("ch.displayName")}</Label>
              <Input
                id="wa-name"
                placeholder={t("ch.displayNamePh")}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
              />
            </div>
            <RoleGated allowed={canAdmin} tooltip={t("agents.noPermission")}>
              <Button type="submit" disabled={connect.isPending || !phone.trim() || !canAdmin}>
                {connect.isPending ? <Spinner aria-hidden /> : null}
                <MessageCircle aria-hidden />
                {t("ch.connect")}
              </Button>
            </RoleGated>
          </form>
          </>
        ) : wa ? (
          <>
            {/* Status row */}
            <div className="flex flex-wrap items-center gap-2">
              {wa.status === "CONNECTED" ? (
                <StatusBadge status="CONNECTED" />
              ) : (
                <StatusBadge status="PENDING" label={t("ch.pendingApproval")} />
              )}
              {waConfigPhone ? (
                <span dir="ltr" className="text-sm tabular-nums text-muted-foreground">
                  {waConfigPhone}
                </span>
              ) : null}
              {waConfigName ? <span className="text-sm">{waConfigName}</span> : null}
              {wa.sandbox ? (
                <Badge variant="outline" className="text-muted-foreground">
                  {t("ch.simMode")}
                </Badge>
              ) : null}
            </div>

            {/* Simulator — ISSUE-030: a NON-PRODUCTION surface, permanently
                labeled as such. With live credentials configured, the API
                refuses simulate outright (loud 403 — the toast carries the
                reason); this badge keeps the truth visible pre-click. */}
            <div className="rounded-xl border p-4">
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-semibold">{t("ch.simulator")}</h3>
                <Badge variant="outline" className="text-muted-foreground">
                  {t("ch.simNonProd")}
                </Badge>
              </div>
              <p className="mb-3 mt-0.5 text-xs text-muted-foreground">{t("ch.simulatorSub")}</p>
              <div className="flex flex-col gap-3">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="wa-from">{t("ch.simFrom")}</Label>
                  <Input id="wa-from" dir="ltr" value={simFrom} onChange={(e) => setSimFrom(e.target.value)} placeholder="+9665xxxxxxx" className="text-start" />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="wa-text">{t("ch.simText")}</Label>
                  <Textarea
                    id="wa-text"
                    value={simText}
                    onChange={(e) => setSimText(e.target.value)}
                    placeholder={t("ch.simTextPh")}
                    rows={2}
                  />
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <RoleGated allowed={canAdmin} tooltip={t("agents.noPermission")}>
                    <Button
                      size="sm"
                      className="min-h-11 min-w-11 sm:min-h-8"
                      disabled={simulate.isPending || !simText.trim() || !simFromValid || !canAdmin}
                      onClick={() => simulate.mutate()}
                    >
                      {simulate.isPending ? <Spinner aria-hidden /> : <Send className="flip-rtl" aria-hidden />}
                      {t("ch.simSend")}
                    </Button>
                  </RoleGated>
                  {lastConversationId ? (
                    <Button size="sm" variant="outline" className="min-h-11 sm:min-h-8" onClick={() => navigate("inbox", { conversationId: lastConversationId })}>
                      {t("ch.openInbox")}
                    </Button>
                  ) : null}
                </div>
              </div>
            </div>

            {/* Disconnect — the confirm dialog is ADMIN-only; below ADMIN the
                entry point is the tooltip-gated disabled pattern (no dead
                trigger that would open a 403 dialog). */}
            {canAdmin ? (
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                  >
                    {t("ch.disconnect")}
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>{t("ch.disconnectTitle")}</AlertDialogTitle>
                    <AlertDialogDescription>{t("ch.disconnectDesc")}</AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
                    <AlertDialogAction
                      className={destructiveDialogAction}
                      disabled={disconnect.isPending}
                      onClick={() => disconnect.mutate(wa.id)}
                    >
                      {disconnect.isPending ? <Spinner /> : null}
                      {t("ch.disconnectConfirm")}
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            ) : (
              <RoleGated allowed={false} tooltip={t("agents.noPermission")}>
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                  disabled
                >
                  {t("ch.disconnect")}
                </Button>
              </RoleGated>
            )}
          </>
        ) : null}

        {channelsQ.isError ? (
          // DS-03 rule: query-level failure renders the shared ErrRetry.
          <ErrRetry onRetry={() => channelsQ.refetch()} errorMessage={errorMessage(channelsQ.error)} className="py-6" />
        ) : null}
      </div>
    </SectionCard>
  );
}
