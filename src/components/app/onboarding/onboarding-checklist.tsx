"use client";
// Post-login onboarding checklist (Task 1-f, Wave P23) — the blocks.so
// onboarding-01 pattern adapted to the kit + design laws: a dismissable
// progress card mounted full-width ABOVE the overview view (see shell/
// view-host.tsx), whose steps derive completion from REAL org data.
//
// Data — BUILD ON the existing aggregate, never re-query per step:
//   GET /api/onboarding → { steps: {key,done}[], dismissed } (agent count,
//   READY knowledge, playground conversations, active agent, WhatsApp
//   connection, membership count). The react-query key ["onboarding"] is the
//   SAME cache entry the overview's inline checklist reads — one fetch, two
//   consumers. The ["agents"] entry (agent-manager gated, same as overview)
//   powers the sole-agent deep links into agent-detail tabs.
//
// Dismissal persistence (org-scoped):
//   • acknowledged-complete → localStorage wasil.onboarding.complete.<orgId>
//     (per-device — no server field exists for it).
//   • non-admin dismissal    → localStorage wasil.onboarding.dismissed.<orgId>
//     (AGENT_MANAGER cannot PATCH org settings, so the flag stays local).
//   • admin/owner dismissal  → the org-wide server flag (PATCH /api/org/
//     settings, the exact control the overview's own hide button uses), so
//     this card and that checklist hide/return TOGETHER via the shared
//     ["onboarding"] cache — a superset of localStorage (cross-device).
//
// Scope: AGENT_MANAGER+ (the setup journey — frontline roles see the
// operational dashboard instead, mirroring the overview's own gating).
// State lives in the inner card, keyed by org id (the settings view's
// WorkspaceTab pattern): an org switch remounts it, so local flags and the
// open step never leak across workspaces — no reset effects needed.

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2, ChevronDown, CircleDashed, EyeOff, LifeBuoy, MoreHorizontal,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { api, errorMessage } from "@/lib/api";
import { can, useApp, viewToQuery, type View } from "@/lib/store";
import { useI18n } from "@/lib/i18n";
import { fmtNumber } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { SectionCard } from "@/components/shared/ui-bits";
import { MIN_ROLE_BY_VIEW } from "@/components/app/shell/nav-config";

/** Step key (from /api/onboarding) → navigation target + the agent-detail tab
 * used when a specific agent is known. ISSUE-107 P3-1: the API now carries
 * step.agentId itself (earliest DRAFT for test/publish; sole ACTIVE for
 * embed) — the UI falls back to the sole-agent case, then the org-wide view
 * (with several candidates, picking one for the user would be a guess). */
const STEP_META: Record<string, { target: View; agentTab?: string }> = {
  createAgent: { target: "agents" },
  addKnowledge: { target: "knowledge", agentTab: "knowledge" },
  testAgent: { target: "agents", agentTab: "playground" },
  publishAgent: { target: "agents", agentTab: "overview" },
  embedWidget: { target: "channels", agentTab: "channels" },
  connectWhatsapp: { target: "channels" },
  inviteTeam: { target: "settings" },
};

/** Single source of truth for view→role gating (same map as the sidebar). */
const viewMinRole = (v: View) => MIN_ROLE_BY_VIEW[v];

// ── org-scoped localStorage persistence ────────────────────────────────────

const dismissedKey = (orgId: string) => `wasil.onboarding.dismissed.${orgId}`;
const completeKey = (orgId: string) => `wasil.onboarding.complete.${orgId}`;

function readFlag(key: string): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(key) === "1";
  } catch {
    return false; // private mode
  }
}

function writeFlag(key: string) {
  try {
    window.localStorage.setItem(key, "1");
  } catch {
    /* private mode — the in-memory flag still applies for this session */
  }
}

// ── progress ring (onboarding-01) ──────────────────────────────────────────

/** Small circular progress arc — filled fraction = completed steps. Token
 * colors only; the adjacent "X/N" span carries the accessible value. */
function ProgressRing({ done, total }: { done: number; total: number }) {
  const pct = total > 0 ? (done / total) * 100 : 0;
  return (
    <svg viewBox="0 0 28 28" className="size-7 -rotate-90 shrink-0" aria-hidden>
      <circle cx="14" cy="14" r="11" fill="none" pathLength={100} strokeWidth={3} className="stroke-muted" />
      <circle
        cx="14"
        cy="14"
        r="11"
        fill="none"
        pathLength={100}
        strokeWidth={3}
        strokeDasharray="100"
        strokeLinecap="round"
        className="stroke-primary transition-[stroke-dashoffset] duration-200"
        style={{ strokeDashoffset: 100 - pct }}
      />
    </svg>
  );
}

// ── component ──────────────────────────────────────────────────────────────

/** Thin org-keyed wrapper — the remount on org switch is the state reset. */
export function OnboardingChecklist() {
  const orgId = useApp((s) => s.activeOrg?.id ?? "");
  return <OnboardingCard key={orgId} orgId={orgId} />;
}

function OnboardingCard({ orgId }: { orgId: string }) {
  const { t, lang } = useI18n();
  const activeRole = useApp((s) => s.activeRole);
  const navigate = useApp((s) => s.navigate);
  const setAgentWizardOpen = useApp((s) => s.setAgentWizardOpen);
  const qc = useQueryClient();

  // The setup checklist is a manager+ journey (same call as the overview's
  // own gating) — frontline roles never see it, and their sessions mount no
  // queries at all (enabled:false).
  const isManager = can(activeRole, "AGENT_MANAGER");
  const canSyncServer = can(activeRole, "ADMIN");

  // Shared cache entries — the overview view mounts the exact same keys, so
  // the two consumers cost ONE request (react-query dedupe).
  const onboarding = useQuery({
    queryKey: ["onboarding"],
    queryFn: () => api.onboarding.get(),
    enabled: isManager,
  });
  // /api/agents requires AGENT_MANAGER — the overview guards the same way.
  const agentsQ = useQuery({
    queryKey: ["agents"],
    queryFn: () => api.agents.list(),
    enabled: isManager,
  });

  // Org-wide dismissal sync (ADMIN-gated PATCH, same endpoint the overview's
  // own hide control uses) — hides this card and that checklist together.
  const dismissMut = useMutation({
    mutationFn: () => api.org.update({ onboardingDismissed: true }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["onboarding"] }),
    onError: (err) => toast.error(t("common.error"), { description: errorMessage(err) }),
  });

  // Local (per-device, org-scoped) flags — read once per org mount.
  const [lsDismissed, setLsDismissed] = useState(() => readFlag(dismissedKey(orgId)));
  const [doneAck, setDoneAck] = useState(() => readFlag(completeKey(orgId)));

  // Accordion state — the first incomplete step opens by default until the
  // user interacts (then their choice wins; fresh data after returning to
  // the overview re-targets the next pending step, like the scaffold's
  // advance-on-complete).
  const [openId, setOpenId] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);

  // Steps — unknown keys (future endpoint additions without copy here) are
  // dropped instead of rendering a leaked i18n key path; counts derive from
  // the rendered set.
  const steps = (onboarding.data?.steps ?? []).filter((s) => STEP_META[s.key]);
  const doneCount = steps.filter((s) => s.done).length;
  const allDone = steps.length > 0 && doneCount === steps.length;
  const soleAgent = agentsQ.data?.length === 1 ? agentsQ.data[0] : null;
  const activeOpen = touched ? openId : (steps.find((s) => !s.done)?.key ?? null);
  const serverDismissed = onboarding.data?.dismissed === true;

  const dismissCard = () => {
    if (canSyncServer) {
      // Admins own the org-wide flag — one dismissal, every surface, and the
      // overview header's "Show" restores them together.
      dismissMut.mutate();
      return;
    }
    // Managers cannot PATCH org settings — persist on this device instead.
    writeFlag(dismissedKey(orgId));
    setLsDismissed(true);
  };

  const acknowledgeComplete = () => {
    writeFlag(completeKey(orgId));
    setDoneAck(true);
  };

  /** CTA navigation — the app's view-switch mechanism (store navigate()).
   * Agent deep-link resolution order (P3-1): the step's own API-provided
   * agentId → the workspace's sole agent → the org-wide view. */
  const startStep = (key: string) => {
    if (key === "createAgent") {
      navigate("agents");
      setAgentWizardOpen(true);
      return;
    }
    const meta = STEP_META[key];
    if (!meta) return;
    const stepAgentId = steps.find((s) => s.key === key)?.agentId ?? null;
    const deepLinkAgent = stepAgentId ?? (soleAgent?.id ?? null);
    if (deepLinkAgent && meta.agentTab) {
      navigate("agent-detail", { agentId: deepLinkAgent, agentTab: meta.agentTab });
      return;
    }
    navigate(meta.target);
    if (key === "inviteTeam" && useApp.getState().view === "settings") {
      // Deep-link the team tab — SettingsView reads #team once at mount
      // (replaceState: no history spam; the guard keeps the URL honest if
      // the navigation was aborted).
      window.history.replaceState(null, "", `${viewToQuery("settings")}#team`);
    }
  };

  // ── render gates (all hooks above run unconditionally) ──────────────────
  if (!isManager) return null;
  if (onboarding.isLoading) {
    return (
      <div className="mb-6">
        <Skeleton className="h-48 w-full rounded-xl" />
      </div>
    );
  }
  // Quiet no-ops: fetch error / empty step set / dismissed (org-wide, this
  // device, or acknowledged-complete). A failed checklist must never block
  // the dashboard — the overview renders on regardless.
  if (steps.length === 0) return null;
  if (serverDismissed || lsDismissed || doneAck) return null;

  const progressVars = { done: fmtNumber(doneCount, lang), total: fmtNumber(steps.length, lang) };

  // ── all-complete: quiet celebration, dismissable ─────────────────────────
  if (allDone) {
    return (
      <section aria-label={t("onboarding.title")} className="mb-6">
        <SectionCard contentClassName="p-6">
          <div className="flex flex-col items-center gap-3 text-center">
            <span className="flex size-10 items-center justify-center rounded-2xl bg-success/10 text-success">
              <CheckCircle2 className="size-5" aria-hidden />
            </span>
            <div>
              <p className="text-sm font-semibold text-foreground">{t("onboarding.allDoneTitle")}</p>
              <p className="mt-1 max-w-sm text-pretty text-sm text-muted-foreground">{t("onboarding.allDoneDesc")}</p>
            </div>
            <Button variant="outline" size="sm" className="min-h-11 px-3 sm:min-h-8" onClick={acknowledgeComplete}>
              {t("onboarding.allDoneDismiss")}
            </Button>
          </div>
        </SectionCard>
      </section>
    );
  }

  // ── checklist ────────────────────────────────────────────────────────────
  return (
    <section aria-label={t("onboarding.title")} className="mb-6">
      <SectionCard
        title={t("onboarding.title")}
        subtitle={t("onboarding.subtitle")}
        actions={
          <div className="flex items-center gap-2">
            <ProgressRing done={doneCount} total={steps.length} />
            <span
              className="text-xs font-semibold tabular-nums text-foreground"
              aria-label={t("onboarding.progressLabel", progressVars)}
            >
              {t("onboarding.progressFraction", progressVars)}
            </span>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-11 text-muted-foreground sm:size-9"
                  aria-label={t("onboarding.options")}
                >
                  <MoreHorizontal aria-hidden />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-48">
                <DropdownMenuItem onClick={dismissCard}>
                  <EyeOff aria-hidden />
                  {t("onboarding.dismissMenu")}
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => navigate("help")}>
                  <LifeBuoy aria-hidden />
                  {t("nav.help")}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        }
      >
        <div className="flex flex-col">
          {steps.map((step, i) => {
            const isOpen = activeOpen === step.key;
            // Rules between rows — suppressed around the open row (it draws
            // its own panel border), exactly the onboarding-01 rhythm.
            const prev = steps[i - 1];
            const showTopBorder = i > 0 && activeOpen !== step.key && activeOpen !== prev?.key;
            const meta = STEP_META[step.key];
            const canOpen = can(activeRole, viewMinRole(meta.target));
            return (
              <div
                key={step.key}
                className={cn(
                  "rounded-lg",
                  showTopBorder && "border-t",
                  isOpen && "border border-border bg-muted",
                )}
              >
                <Collapsible
                  open={isOpen}
                  onOpenChange={(open) => {
                    setTouched(true);
                    setOpenId(open ? step.key : null);
                  }}
                >
                  <CollapsibleTrigger className="group/collapsible block w-full cursor-pointer rounded-lg text-start outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
                    <span className="flex min-h-11 items-center gap-3 py-2.5 ps-3 pe-2">
                      {step.done ? (
                        <CheckCircle2 className="size-5 shrink-0 fill-success/15 text-success" aria-hidden />
                      ) : (
                        <CircleDashed className="size-5 shrink-0 text-muted-foreground/40" aria-hidden />
                      )}
                      <span
                        className={cn(
                          "min-w-0 flex-1 text-sm",
                          step.done ? "text-muted-foreground line-through" : "font-medium text-foreground",
                        )}
                      >
                        {t(`onboarding.steps.${step.key}.title`)}
                        {step.done ? <span className="sr-only">{t("onboarding.stepDoneSr")}</span> : null}
                      </span>
                      <ChevronDown
                        className="size-4 shrink-0 text-muted-foreground transition-transform duration-200 group-data-[state=open]/collapsible:rotate-180"
                        aria-hidden
                      />
                    </span>
                  </CollapsibleTrigger>
                  <CollapsibleContent className="pb-4 ps-11 pe-3">
                    <p className="text-pretty text-sm leading-relaxed text-muted-foreground sm:max-w-md">
                      {t(`onboarding.steps.${step.key}.desc`)}
                    </p>
                    <div className="mt-3">
                      {step.done ? (
                        <span className="text-xs font-medium text-success">{t("onboarding.doneLabel")}</span>
                      ) : canOpen ? (
                        <Button size="sm" className="min-h-11 px-3 sm:min-h-8" onClick={() => startStep(step.key)}>
                          {t(`onboarding.steps.${step.key}.cta`)}
                        </Button>
                      ) : (
                        // Role-gated step: say WHY there is no CTA instead of
                        // a silent dead row (same contract as the overview).
                        <p className="text-xs text-muted-foreground">{t("onboarding.lockedNote")}</p>
                      )}
                    </div>
                  </CollapsibleContent>
                </Collapsible>
              </div>
            );
          })}
        </div>
      </SectionCard>
    </section>
  );
}
