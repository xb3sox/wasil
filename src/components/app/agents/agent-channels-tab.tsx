"use client";
import * as React from "react";
import { useMutation } from "@tanstack/react-query";
import { api, errorMessage } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import type { AgentDTO, WidgetConfig } from "@/lib/types";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Switch } from "@/components/ui/switch";
import { SectionCard, Spinner } from "@/components/shared/ui-bits";
import { WIDGET_PALETTE as WIDGET_COLORS } from "@/lib/widget-brand";
import { Copy, MessageCircle, Plus, X } from "lucide-react";
import { newRowId, withIds } from "./custom-actions";

// Prompt starters (Chatbase-style chips) — hard cap shown in the UI and enforced on save.
const MAX_PROMPTS = 4;

/** Auto-open delay parsing — accepts Arabic-Indic digits (٥ → 5); null = invalid. */
function parseDelaySeconds(raw: string): number | null {
  const norm = raw
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .trim();
  if (!norm) return 0; // empty = off
  if (!/^\d{1,3}$/.test(norm)) return null;
  const n = Math.floor(Number(norm));
  return n >= 0 && n <= 60 ? n : null;
}

/* ─────────────────────────── Channels tab ─────────────────────────── */

/** Last-saved snapshot of the widget-config draft — the dirty flag compares against it. */
type ChBaseline = {
  color: string;
  position: "start" | "end";
  welcomeMessage: string;
  displayName: string;
  prompts: string;
  showBranding: boolean;
  delayRaw: string;
  hideBranding: boolean;
  avatarInitial: string;
  /* ISSUE-127 C3 — pre-chat draft snapshot (JSON of the 3 flags). */
  preChat: string;
};

function widgetBaselineOf(a: AgentDTO): ChBaseline {
  const wc = (a.widgetConfig ?? {}) as WidgetConfig;
  return {
    color: wc.color ?? WIDGET_COLORS[0],
    position: wc.position ?? "end",
    welcomeMessage: wc.welcomeMessage ?? "",
    displayName: wc.displayName ?? "",
    prompts: JSON.stringify(wc.suggestedPrompts?.length ? wc.suggestedPrompts.slice(0, MAX_PROMPTS) : [""]),
    showBranding: wc.showBranding ?? true,
    delayRaw: String(wc.delay ?? 0),
    hideBranding: Boolean(wc.hideBranding),
    avatarInitial: wc.avatarInitial ?? "",
    preChat: JSON.stringify(wc.preChat ?? { enabled: false, askName: false, askPhone: false }),
  };
}

export function ChannelsTab({ agent, canManage, invalidate, onDirtyChange }: { agent: AgentDTO; canManage: boolean; invalidate: () => void; onDirtyChange?: (dirty: boolean) => void }) {
  const { t } = useI18n();

  const [color, setColor] = React.useState(agent.widgetConfig?.color ?? WIDGET_COLORS[0]);
  const [position, setPosition] = React.useState<"start" | "end">(agent.widgetConfig?.position ?? "end");
  const [welcomeMessage, setWelcomeMessage] = React.useState(agent.widgetConfig?.welcomeMessage ?? "");
  const [displayName, setDisplayName] = React.useState(agent.widgetConfig?.displayName ?? "");
  // Prompt starters always render at least one (possibly blank) row — blank rows
  // are dropped on save. Branding is on by default when absent.
  const [prompts, setPrompts] = React.useState<{ id: string; value: string }[]>(
    agent.widgetConfig?.suggestedPrompts?.length ? withIds(agent.widgetConfig.suggestedPrompts.slice(0, MAX_PROMPTS)) : withIds([""]),
  );
  const [showBranding, setShowBranding] = React.useState(agent.widgetConfig?.showBranding ?? true);
  // Task 4-b — auto-open delay (0 = off), white-label v2 and the bubble letter.
  const [delayRaw, setDelayRaw] = React.useState(String((agent.widgetConfig as WidgetConfig).delay ?? 0));
  const [delayError, setDelayError] = React.useState(false);
  const [hideBranding, setHideBranding] = React.useState(Boolean((agent.widgetConfig as WidgetConfig).hideBranding));
  const [avatarInitial, setAvatarInitial] = React.useState((agent.widgetConfig as WidgetConfig).avatarInitial ?? "");
  // ISSUE-127 C3 — pre-chat form (opt-in, PII-free by default when absent).
  // Strict `=== true` seeding keeps a config-less agent matching the
  // all-off baseline (no phantom dirty flag); the toggle-on handler arms
  // the name so an enabled form never dead-ends with zero fields.
  const [preChatOn, setPreChatOn] = React.useState(Boolean((agent.widgetConfig as WidgetConfig).preChat?.enabled));
  const [preAskName, setPreAskName] = React.useState((agent.widgetConfig as WidgetConfig).preChat?.askName === true);
  const [preAskPhone, setPreAskPhone] = React.useState((agent.widgetConfig as WidgetConfig).preChat?.askPhone === true);
  const [preChatError, setPreChatError] = React.useState(false);
  const [origin, setOrigin] = React.useState("");
  const [copied, setCopied] = React.useState(false);
  const copyTimerRef = React.useRef<number | null>(null);
  const [baseline, setBaseline] = React.useState<ChBaseline>(() => widgetBaselineOf(agent));

  // Allowed-origin allowlist (widget hotlinking gate). Server semantics: an
  // empty list = allow every site; otherwise only listed hosts may embed.
  const [origins, setOrigins] = React.useState<{ id: string; value: string }[]>(() => withIds(agent.allowedOrigins ?? []));
  const [originsBaseline, setOriginsBaseline] = React.useState<string[]>(agent.allowedOrigins ?? []);
  const [originErrors, setOriginErrors] = React.useState<Record<number, boolean>>({});
  const seededOriginsRef = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (seededOriginsRef.current === agent.id) return;
    seededOriginsRef.current = agent.id;
    setOrigins(withIds(agent.allowedOrigins ?? []));
    setOriginsBaseline(agent.allowedOrigins ?? []);
  }, [agent.id, agent.allowedOrigins]);

  const originsDirty = JSON.stringify(origins.map((o) => o.value)) !== JSON.stringify(originsBaseline);

  const originsMut = useMutation({
    mutationFn: (list: string[]) => api.agents.update(agent.id, { allowedOrigins: list }),
    onSuccess: (_d, list) => {
      setOrigins(withIds(list));
      setOriginsBaseline(list);
      setOriginErrors({});
      toast.success(t("agents.savedToast"));
      invalidate();
    },
    onError: (err) => toast.error(t("common.error"), { description: errorMessage(err) }),
  });

  // Strip scheme + path so "https://www.example.com/page" normalizes to what
  // the server-side origin check compares (host[:port]); then validate shape.
  const normalizeOriginInput = (raw: string) =>
    raw
      .trim()
      .replace(/^[a-zA-Z][a-zA-Z\d+.-]*:\/\//, "")
      .replace(/\/.*/, "")
      .toLowerCase();
  const ORIGIN_RE = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+(:\d{1,5})?$/;

  const saveOrigins = () => {
    const cleaned: string[] = [];
    const errs: Record<number, boolean> = {};
    origins.forEach(({ value: raw }, i) => {
      const host = normalizeOriginInput(raw);
      if (!raw.trim()) return; // silently drop blank rows, like prompt starters
      if (!ORIGIN_RE.test(host)) {
        errs[i] = true;
        return;
      }
      if (!cleaned.includes(host)) cleaned.push(host);
    });
    setOriginErrors(errs);
    if (Object.keys(errs).length > 0) return;
    originsMut.mutate(cleaned);
  };

  const seededWidgetRef = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (seededWidgetRef.current === agent.id) return;
    seededWidgetRef.current = agent.id;
    setBaseline(widgetBaselineOf(agent));
    setColor(agent.widgetConfig?.color ?? WIDGET_COLORS[0]);
    setPosition(agent.widgetConfig?.position ?? "end");
    setWelcomeMessage(agent.widgetConfig?.welcomeMessage ?? "");
    setDisplayName(agent.widgetConfig?.displayName ?? "");
    setPrompts(agent.widgetConfig?.suggestedPrompts?.length ? withIds(agent.widgetConfig.suggestedPrompts.slice(0, MAX_PROMPTS)) : withIds([""]));
    setShowBranding(agent.widgetConfig?.showBranding ?? true);
    setDelayRaw(String((agent.widgetConfig as WidgetConfig).delay ?? 0));
    setDelayError(false);
    setHideBranding(Boolean((agent.widgetConfig as WidgetConfig).hideBranding));
    setAvatarInitial((agent.widgetConfig as WidgetConfig).avatarInitial ?? "");
    setPreChatOn(Boolean((agent.widgetConfig as WidgetConfig).preChat?.enabled));
    setPreAskName((agent.widgetConfig as WidgetConfig).preChat?.askName === true);
    setPreAskPhone((agent.widgetConfig as WidgetConfig).preChat?.askPhone === true);
    setPreChatError(false);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- field-scoped by design: `agent` gets a new object identity on every background refetch; depending on it wholesale would clobber in-progress draft edits; re-sync only on field change
  }, [agent.id, agent.widgetConfig]);

  React.useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  // Clear the "copied" timeout on unmount so it never fires on a dead component.
  React.useEffect(
    () => () => {
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    },
    [],
  );

  const saveMut = useMutation({
    mutationFn: (cfg: WidgetConfig) => api.agents.update(agent.id, { widgetConfig: cfg }),
    onSuccess: () => {
      toast.success(t("agents.savedToast"));
      invalidate();
    },
    onError: (err) => {
      // Failed save restores the agent baseline so the form stays dirty.
      setBaseline(widgetBaselineOf(agent));
      toast.error(t("common.error"), { description: errorMessage(err) });
    },
  });

  // Dirty = draft differs from the last saved snapshot; reported up so the
  // parent can demand confirmation before a tab switch unmounts the form.
  // The origins editor shares the tab: its own baseline participates too.
  const dirty =
    color !== baseline.color ||
    position !== baseline.position ||
    welcomeMessage !== baseline.welcomeMessage ||
    displayName !== baseline.displayName ||
    JSON.stringify(prompts.map((p) => p.value)) !== baseline.prompts ||
    showBranding !== baseline.showBranding ||
    delayRaw !== baseline.delayRaw ||
    hideBranding !== baseline.hideBranding ||
    avatarInitial !== baseline.avatarInitial ||
    JSON.stringify({ enabled: preChatOn, askName: preAskName, askPhone: preAskPhone }) !== baseline.preChat ||
    originsDirty;

  React.useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);

  const updatePrompt = (i: number, v: string) => setPrompts((prev) => prev.map((p, j) => (j === i ? { ...p, value: v } : p)));
  const removePrompt = (i: number) => setPrompts((prev) => (prev.length <= 1 ? withIds([""]) : prev.filter((_, j) => j !== i)));
  const addPrompt = () => setPrompts((prev) => (prev.length >= MAX_PROMPTS ? prev : [...prev, { id: newRowId(), value: "" }]));

  const snippet = `<script src="${origin}/widget.js" data-agent="${agent.publicId}" defer></script>`;

  const copySnippet = async () => {
    try {
      await navigator.clipboard.writeText(snippet);
      setCopied(true);
      toast.success(t("common.copied"));
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error(t("common.error"), { description: t("agents.clipboardFail") });
    }
  };

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <SectionCard title={t("agents.chTitle")} subtitle={t("agents.chSub")}>
        <fieldset disabled={!canManage} className="flex flex-col gap-4 disabled:opacity-70">
          <div className="flex flex-col gap-1.5">
            <Label>{t("agents.chColor")}</Label>
            <div className="flex flex-wrap items-center gap-2" role="group" aria-label={t("agents.chColor")}>
              {WIDGET_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-pressed={color === c}
                  aria-label={`${t("agents.chColor")} ${c}`}
                  onClick={() => setColor(c)}
                  className={cn(
                    "size-9 rounded-full border border-foreground/10 transition focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
                    color === c ? "scale-105" : "hover:scale-105",
                  )}
                  // Selected ring in the SWATCH'S own color (user-chosen data —
                  // the design system's primary ring would lie about the pick).
                  style={{ backgroundColor: c, boxShadow: color === c ? `0 0 0 2px ${c}` : undefined }}
                />
              ))}
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label>{t("agents.chPosition")}</Label>
            <RadioGroup value={position} onValueChange={(v) => setPosition(v as "start" | "end")} className="grid grid-cols-2 gap-2">
              {(["start", "end"] as const).map((p) => (
                <Label
                  key={p}
                  htmlFor={`ch-pos-${p}`}
                  className={cn("flex cursor-pointer items-center gap-2 rounded-xl border p-3 text-sm font-medium transition", position === p ? "border-primary bg-primary/5 ring-1 ring-primary" : "hover:border-primary/40")}
                >
                  <RadioGroupItem id={`ch-pos-${p}`} value={p} />
                  {t(p === "start" ? "agents.chPosStart" : "agents.chPosEnd")}
                </Label>
              ))}
            </RadioGroup>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="ch-welcome">{t("agents.chWelcome")}</Label>
            <Input id="ch-welcome" value={welcomeMessage} onChange={(e) => setWelcomeMessage(e.target.value)} placeholder={t("agents.chWelcomePh")} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="ch-display">{t("agents.chDisplayName")}</Label>
            <Input id="ch-display" value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder={t("agents.chDisplayNamePh")} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="ch-prompt-0">{t("widgetCfg.promptsTitle")}</Label>
            <p className="text-xs text-muted-foreground">{t("widgetCfg.promptsSub")}</p>
            <div className="flex flex-col gap-2" role="list" aria-label={t("widgetCfg.promptsTitle")}>
              {prompts.map((p, i) => (
                <div key={p.id} role="listitem" className="flex items-center gap-2">
                  <Input
                    id={`ch-prompt-${i}`}
                    value={p.value}
                    onChange={(e) => updatePrompt(i, e.target.value)}
                    placeholder={t("widgetCfg.promptsPh")}
                    maxLength={120}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-11 shrink-0 text-muted-foreground hover:text-destructive sm:size-9"
                    disabled={prompts.length <= 1}
                    onClick={() => removePrompt(i)}
                    aria-label={t("common.remove")}
                  >
                    <X aria-hidden />
                  </Button>
                </div>
              ))}
            </div>
            <Button type="button" variant="outline" size="sm" onClick={addPrompt} disabled={prompts.length >= MAX_PROMPTS}>
              <Plus aria-hidden />
              {t("widgetCfg.addPrompt")}
            </Button>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="ch-delay">{t("wactions.delay")}</Label>
              <Input
                id="ch-delay"
                type="number"
                min={0}
                max={60}
                step={1}
                inputMode="numeric"
                dir="ltr"
                value={delayRaw}
                onChange={(e) => {
                  setDelayRaw(e.target.value);
                  setDelayError(false);
                }}
                aria-invalid={delayError}
                aria-describedby={delayError ? "ch-delay-error" : "ch-delay-hint"}
              />
              {delayError ? (
                <p id="ch-delay-error" className="text-xs text-destructive" role="alert">{t("wactions.delayInvalid")}</p>
              ) : (
                <p id="ch-delay-hint" className="text-xs text-muted-foreground">{t("wactions.delayHint")}</p>
              )}
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="ch-avatar-initial">{t("wactions.avatarInitial")}</Label>
              <Input
                id="ch-avatar-initial"
                value={avatarInitial}
                maxLength={2}
                onChange={(e) => setAvatarInitial(e.target.value)}
                placeholder={t("wactions.avatarInitialPh")}
                aria-describedby={`ch-avatar-initial-hint`}
              />
              <p id="ch-avatar-initial-hint" className="text-xs text-muted-foreground">{t("wactions.avatarInitialHint")}</p>
            </div>
          </div>
          <div className="flex items-center justify-between gap-3 rounded-xl border p-4">
            <Label htmlFor="ch-branding" className="text-sm font-semibold">{t("widgetCfg.branding")}</Label>
            <Switch id="ch-branding" checked={showBranding} onCheckedChange={setShowBranding} className="shrink-0" />
          </div>
          <div className="flex items-center justify-between gap-3 rounded-xl border p-4">
            <div className="min-w-0">
              <Label htmlFor="ch-hide-branding" className="text-sm font-semibold">{t("wactions.hideBranding")}</Label>
              <p className="mt-0.5 text-xs text-muted-foreground">{t("wactions.hideBrandingHint")}</p>
            </div>
            <Switch id="ch-hide-branding" checked={hideBranding} onCheckedChange={setHideBranding} className="shrink-0" />
          </div>
          {/* ISSUE-127 C3 — pre-chat form: master opt-in + which fields to ask.
              Default OFF (absent config = PII-free widget); enabling with both
              fields off is blocked here and by the server's zod refine. */}
          <div className="flex flex-col gap-3 rounded-xl border p-4">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <Label htmlFor="ch-prechat" className="text-sm font-semibold">{t("wactions.preChatTitle")}</Label>
                <p className="mt-0.5 text-xs text-muted-foreground">{t("wactions.preChatHint")}</p>
              </div>
              <Switch
                id="ch-prechat"
                checked={preChatOn}
                onCheckedChange={(v) => {
                  setPreChatOn(v);
                  setPreChatError(false);
                  // Turning the form on with no field armed would dead-end the
                  // visitor — default to asking the name (least PII, and the
                  // server refine demands at least one field anyway).
                  if (v && !preAskName && !preAskPhone) setPreAskName(true);
                }}
                className="shrink-0"
              />
            </div>
            {preChatOn ? (
              <div className="flex flex-col gap-2 sm:flex-row sm:gap-3">
                <label className="flex flex-1 cursor-pointer items-center justify-between gap-3 rounded-lg border bg-card px-3 py-2.5">
                  <span className="text-sm">{t("wactions.preChatAskName")}</span>
                  <Switch checked={preAskName} onCheckedChange={(v) => { setPreAskName(v); setPreChatError(false); }} />
                </label>
                <label className="flex flex-1 cursor-pointer items-center justify-between gap-3 rounded-lg border bg-card px-3 py-2.5">
                  <span className="text-sm">{t("wactions.preChatAskPhone")}</span>
                  <Switch checked={preAskPhone} onCheckedChange={(v) => { setPreAskPhone(v); setPreChatError(false); }} />
                </label>
              </div>
            ) : null}
            {preChatError ? (
              <p className="text-xs text-destructive" role="alert">{t("wactions.preChatNeedOne")}</p>
            ) : null}
          </div>
          <Button
            onClick={() => {
              // Blank/whitespace rows are dropped, trimmed and capped at 4; the
              // rest of widgetConfig (color/position/welcome/displayName) is
              // merged as before so nothing previously saved is lost.
              const suggestedPrompts = prompts.map((p) => p.value.trim()).filter(Boolean).slice(0, MAX_PROMPTS);
              const delay = parseDelaySeconds(delayRaw);
              if (delay === null) {
                setDelayError(true);
                return;
              }
              setDelayError(false);
              // Surrogate-safe trim to ≤2 characters. Empty string is sent
              // deliberately — the PATCH merge is spread-based, so "" is the
              // only way to clear a previously saved initial ("" = derived
              // from displayName inside the widget).
              const avInitial = Array.from(avatarInitial.trim()).slice(0, 2).join("");
              // ISSUE-127 C3 — an enabled form with no fields would strand the
              // visitor on a dead screen; the server refine rejects it too.
              if (preChatOn && !preAskName && !preAskPhone) {
                setPreChatError(true);
                return;
              }
              setPreChatError(false);
              const cfg: WidgetConfig = {
                ...(agent.widgetConfig as WidgetConfig),
                color,
                position,
                welcomeMessage,
                displayName,
                suggestedPrompts,
                showBranding,
                delay,
                hideBranding,
                avatarInitial: avInitial,
                preChat: { enabled: preChatOn, askName: preAskName, askPhone: preAskPhone },
              };
              // Snapshot the raw form (pre-normalization) so the dirty flag goes
              // quiet right away; a failed save restores the agent baseline.
              setBaseline({ color, position, welcomeMessage, displayName, prompts: JSON.stringify(prompts.map((p) => p.value)), showBranding, delayRaw, hideBranding, avatarInitial, preChat: JSON.stringify({ enabled: preChatOn, askName: preAskName, askPhone: preAskPhone }) });
              saveMut.mutate(cfg);
            }}
            disabled={!canManage || saveMut.isPending}
          >
            {saveMut.isPending ? <Spinner /> : null}
            {t("common.save")}
          </Button>
        </fieldset>
      </SectionCard>

      {/* Live widget preview — mirrors the draft config (color, position,
          welcome, name, prompts) with zero dependencies. */}
      <SectionCard title={t("agents.chPreviewTitle")} subtitle={t("agents.chPreviewNote")} className="h-fit">
        <WidgetPreview
          agentName={agent.name}
          color={color}
          position={position}
          welcome={welcomeMessage}
          fallbackWelcome={agent.greeting ?? ""}
          displayName={displayName}
          avatarInitial={avatarInitial}
          prompts={prompts.map((p) => p.value.trim()).filter(Boolean).slice(0, 3)}
        />
      </SectionCard>

      <SectionCard
        title={t("agents.chEmbed")}
        actions={
          <Button variant="outline" size="sm" onClick={() => void copySnippet()}>
            <Copy aria-hidden />
            {copied ? t("common.copied") : t("agents.chCopy")}
          </Button>
        }
      >
        <pre dir="ltr" className="scroll-slim overflow-x-auto rounded-md bg-muted p-3 text-start text-xs leading-relaxed ring-1 ring-border/60">
          <code>{snippet}</code>
        </pre>
        <p className="mt-2 text-xs text-muted-foreground">{t("agents.chEmbedNote")}</p>
      </SectionCard>

      <SectionCard title={t("agents.originsTitle")} subtitle={t("agents.originsSub")}>
        <fieldset disabled={!canManage} className="flex flex-col gap-3 disabled:opacity-70">
          {origins.length === 0 ? (
            <p className="text-xs text-muted-foreground">{t("agents.originsAll")}</p>
          ) : null}
          <div className="flex flex-col gap-2">
            {origins.map((o, i) => (
              <div key={o.id}>
                <div className="flex items-center gap-2">
                  <Input
                    value={o.value}
                    onChange={(e) => {
                      setOrigins((prev) => prev.map((p, j) => (j === i ? { ...p, value: e.target.value } : p)));
                      if (originErrors[i]) setOriginErrors((prev) => ({ ...prev, [i]: false }));
                    }}
                    dir="ltr"
                    placeholder={t("agents.originsPh")}
                    aria-invalid={!!originErrors[i]}
                    aria-label={`${t("agents.originsTitle")} ${i + 1}`}
                    aria-describedby={originErrors[i] ? `origin-error-${i}` : undefined}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-11 shrink-0 text-muted-foreground hover:text-destructive sm:size-9"
                    onClick={() => setOrigins((prev) => prev.filter((_, j) => j !== i))}
                    aria-label={t("common.remove")}
                  >
                    <X aria-hidden />
                  </Button>
                </div>
                {/* Inline error on the OFFENDING row (was a detached loop below). */}
                {originErrors[i] ? (
                  <p id={`origin-error-${i}`} className="mt-1 text-xs text-destructive" role="alert">{t("agents.originsInvalid")}</p>
                ) : null}
              </div>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={origins.length >= 20}
              onClick={() => setOrigins((prev) => [...prev, { id: newRowId(), value: "" }])}
            >
              <Plus aria-hidden />
              {t("agents.originsAdd")}
            </Button>
            <Button onClick={saveOrigins} disabled={!canManage || originsMut.isPending || (!originsDirty && origins.length > 0)}>
              {originsMut.isPending ? <Spinner /> : null}
              {t("common.save")}
            </Button>
          </div>
        </fieldset>
      </SectionCard>
    </div>
  );
}

/* ────────────────────── Live widget preview (mock) ────────────────────── */

function WidgetPreview({
  agentName,
  color,
  position,
  welcome,
  fallbackWelcome,
  displayName,
  avatarInitial,
  prompts,
}: {
  agentName: string;
  color: string;
  position: "start" | "end";
  welcome: string;
  /** Saved agent greeting — used when the draft welcome field is empty. */
  fallbackWelcome: string;
  displayName: string;
  avatarInitial: string;
  prompts: string[];
}) {
  const { t, lang } = useI18n();
  const headerName = displayName.trim() || agentName;
  // Fallback chain: draft welcome → saved greeting → placeholder demo copy.
  const bubbleText = welcome.trim() || fallbackWelcome.trim() || t("agents.chWelcomePh");
  // Tinted bubble from the USER-CHOSEN widget color (color-mix on user data is
  // allowed by the design system — same rule as the palette swatches).
  const tintedBg = `color-mix(in srgb, ${color} 12%, white)`;
  const tintedBorder = `color-mix(in srgb, ${color} 30%, white)`;
  const initial = (avatarInitial.trim() || Array.from(headerName.trim())[0] || "?").slice(0, 2);

  return (
    <div dir={lang === "ar" ? "rtl" : "ltr"} className="flex flex-col gap-3">
      {/* Mini widget panel */}
      <div className="overflow-hidden rounded-xl border bg-background">
        {/* Header — status dot in the chosen color + display name */}
        <div className="flex items-center gap-2 border-b px-3 py-2.5">
          <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: color }} />
          <span className="min-w-0 truncate text-sm font-semibold" dir="auto">{headerName}</span>
        </div>
        <div className="flex min-h-32 flex-col gap-2.5 p-3">
          {/* AI bubble — tinted with the chosen accent */}
          <div className="flex items-start justify-start gap-2">
            <span
              aria-hidden
              className="flex size-7 shrink-0 items-center justify-center rounded-full text-2xs font-bold"
              style={{ backgroundColor: tintedBg, color, border: `1px solid ${tintedBorder}` }}
            >
              {initial}
            </span>
            <div
              className="max-w-[85%] rounded-2xl px-3 py-2 text-sm leading-relaxed"
              style={{ backgroundColor: tintedBg, border: `1px solid ${tintedBorder}` }}
              dir="auto"
            >
              {bubbleText}
            </div>
          </div>
          {/* Prompt starters — first three, as chips */}
          {prompts.length > 0 ? (
            <div className="flex flex-wrap justify-start gap-1.5 ps-9">
              {prompts.map((p) => (
                <span
                  key={p}
                  className="inline-flex max-w-full items-center rounded-full border bg-card px-2.5 py-1 text-2xs text-muted-foreground"
                  dir="auto"
                >
                  <span className="truncate">{p}</span>
                </span>
              ))}
            </div>
          ) : null}
        </div>
        {/* Launcher — position-aware (start/end of the screen) */}
        <div className={cn("flex border-t px-3 py-2.5", position === "start" ? "justify-start" : "justify-end")}>
          <span
            aria-hidden
            className="flex size-11 items-center justify-center rounded-full"
            style={{ backgroundColor: color }}
          >
            <MessageCircle className="size-5 text-white" />
          </span>
        </div>
      </div>
    </div>
  );
}
