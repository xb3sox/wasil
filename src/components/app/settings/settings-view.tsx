"use client";
// Settings — workspace profile, team management, data & privacy, integrations, audit log.
import * as React from "react";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle, Building2, Copy, DatabaseBackup, Download, KeyRound, Lock, MailCheck, MonitorSmartphone, Pencil, ShieldCheck,
  Trash2, UserPlus, Webhook, X, Zap,
} from "lucide-react";
import type { ApiKeyDTO, InviteDTO, Role, TeamMemberDTO, WebhookEndpointDTO, WebhookEvent } from "@/lib/types";
import { WEBHOOK_EVENTS } from "@/lib/types";
import { api, errorMessage } from "@/lib/api";
import { can, useApp } from "@/lib/store";
import { useI18n } from "@/lib/i18n";
import { planOf } from "@/lib/plans";
import { fmtDate, fmtDateTime, fmtNumber, fmtRelative } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Avatar, EmptyState, PageHeader, SectionCard, destructiveDialogAction, Spinner, ErrRetry } from "@/components/shared/ui-bits";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { toast } from "sonner";

// One industry taxonomy across the app: signup (auth-panel) and the agent
// wizard use ECOMMERCE/REAL_ESTATE/SERVICES/APPOINTMENTS/OTHER — settings used
// to own a DIFFERENT set (RETAIL, RESTAURANTS, …), so orgs created via signup
// rendered a raw "ECOMMERCE" enum in this trigger. The canonical five come
// first; the legacy values stay selectable so pre-existing orgs keep a label.
const INDUSTRIES = [
  "ECOMMERCE",
  "REAL_ESTATE",
  "SERVICES",
  "APPOINTMENTS",
  "OTHER",
  "RETAIL",
  "RESTAURANTS",
  "HEALTH",
  "EDUCATION",
  "TECH",
] as const;
const INDUSTRY_LABEL: Record<string, string> = {
  ECOMMERCE: "auth.industryEcommerce",
  REAL_ESTATE: "auth.industryRealEstate",
  SERVICES: "auth.industryServices",
  APPOINTMENTS: "auth.industryAppointments",
  OTHER: "auth.industryOther",
  RETAIL: "st.indRetail",
  RESTAURANTS: "st.indRestaurants",
  HEALTH: "st.indHealth",
  EDUCATION: "st.indEducation",
  TECH: "st.indTech",
};

const ROLE_LABEL: Record<Role, string> = {
  OWNER: "st.roleOwner",
  ADMIN: "st.roleAdmin",
  AGENT_MANAGER: "st.roleAgentManager",
  SUPPORT_AGENT: "st.roleSupportAgent",
  VIEWER: "st.roleViewer",
};

const ASSIGNABLE: Role[] = ["ADMIN", "AGENT_MANAGER", "SUPPORT_AGENT", "VIEWER"];
const RETENTION_OPTIONS = [90, 180, 365];

export function SettingsView() {
  const { t } = useI18n();
  const activeOrg = useApp((s) => s.activeOrg);
  const activeRole = useApp((s) => s.activeRole);
  // API keys & webhooks are ADMIN+ only on the backend (requireAuth) — the
  // whole tab is hidden below that so VIEWER/SUPPORT_AGENT never see a 403 UI.
  const isAdmin = can(activeRole, "ADMIN");
  return (
    <div className="flex flex-col gap-6" data-view="settings">
      <PageHeader title={t("st.title")} subtitle={t("st.subtitle")} />
      <Tabs defaultValue="workspace">
        <TabsList className="h-auto w-full flex-wrap justify-start sm:w-auto sm:flex-nowrap">
          <TabsTrigger value="workspace">{t("st.tabWorkspace")}</TabsTrigger>
          <TabsTrigger value="security">{t("authfix.tabSecurity")}</TabsTrigger>
          <TabsTrigger value="team">{t("st.tabTeam")}</TabsTrigger>
          <TabsTrigger value="data">{t("st.tabData")}</TabsTrigger>
          {isAdmin ? <TabsTrigger value="integrations">{t("settingsfix.integrations")}</TabsTrigger> : null}
          <TabsTrigger value="audit">{t("st.tabAudit")}</TabsTrigger>
        </TabsList>
        <TabsContent value="workspace" className="mt-4">
          {/* key: remount per org — local form state can never carry a stale
              org's profile into a Save after switching workspaces. */}
          <WorkspaceTab key={activeOrg?.id ?? "none"} />
        </TabsContent>
        <TabsContent value="security" className="mt-4">
          <SecurityTab />
        </TabsContent>
        <TabsContent value="team" className="mt-4">
          <TeamTab />
        </TabsContent>
        <TabsContent value="data" className="mt-4">
          <DataTab />
        </TabsContent>
        {isAdmin ? (
          <TabsContent value="integrations" className="mt-4">
            <IntegrationsTab />
          </TabsContent>
        ) : null}
        <TabsContent value="audit" className="mt-4">
          <AuditTab />
        </TabsContent>
      </Tabs>
    </div>
  );
}

/* ─────────────────────────── Workspace ─────────────────────────── */

function WorkspaceTab() {
  const { t, lang, setLang } = useI18n();
  const activeOrg = useApp((s) => s.activeOrg);
  const activeRole = useApp((s) => s.activeRole);
  const setActiveOrg = useApp((s) => s.setActiveOrg);
  const setSettingsDirty = useApp((s) => s.setSettingsDirty);
  const qc = useQueryClient();
  const isAdmin = can(activeRole, "ADMIN");

  const [name, setName] = useState(activeOrg?.name ?? "");
  const [industry, setIndustry] = useState(activeOrg?.industry ?? "");
  const [website, setWebsite] = useState(activeOrg?.website ?? "");
  const [description, setDescription] = useState(activeOrg?.description ?? "");
  // (Org-switch staleness is handled by the parent's key={orgId} remount —
  // the form reseeds from the newly active org without an effect.)

  // Report unsaved edits to the shell: navigating away unmounts this view and
  // would silently drop typed input — navigate() now asks before discarding.
  const dirty =
    !!activeOrg &&
    (name !== (activeOrg.name ?? "") ||
      industry !== (activeOrg.industry ?? "") ||
      website !== (activeOrg.website ?? "") ||
      description !== (activeOrg.description ?? ""));
  React.useEffect(() => {
    setSettingsDirty(dirty);
    return () => setSettingsDirty(false);
  }, [dirty, setSettingsDirty]);

  const update = useMutation({
    mutationFn: (data: Parameters<typeof api.org.update>[0]) => api.org.update(data),
    onSuccess: (res) => {
      setActiveOrg(res.org, activeRole);
      toast.success(t("common.success"), { description: t("st.savedToast") });
      qc.invalidateQueries({ queryKey: ["me"] });
    },
    onError: (err) => toast.error(t("common.error"), { description: errorMessage(err) }),
  });

  if (!activeOrg) return null;
  const plan = planOf(activeOrg.plan);
  const knownIndustry = industry && (INDUSTRIES as readonly string[]).includes(industry);

  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <SectionCard title={t("st.wsTitle")} className="lg:col-span-2">
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!isAdmin || !name.trim()) return;
            update.mutate({ name: name.trim(), industry, website, description });
          }}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="ws-name">{t("st.wsName")}</Label>
              <Input id="ws-name" value={name} onChange={(e) => setName(e.target.value)} disabled={!isAdmin} required />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="ws-industry">{t("st.wsIndustry")}</Label>
              <Select value={industry} onValueChange={setIndustry} disabled={!isAdmin}>
                <SelectTrigger id="ws-industry" className="w-full">
                  <SelectValue placeholder={t("st.wsIndustry")} />
                </SelectTrigger>
                <SelectContent>
                  {INDUSTRIES.map((ind) => (
                    <SelectItem key={ind} value={ind}>
                      {t(INDUSTRY_LABEL[ind])}
                    </SelectItem>
                  ))}
                  {industry && !knownIndustry ? <SelectItem value={industry}>{industry}</SelectItem> : null}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="ws-website">{t("st.wsWebsite")}</Label>
              <Input id="ws-website" dir="ltr" value={website} onChange={(e) => setWebsite(e.target.value)} disabled={!isAdmin} placeholder="https://" className="text-start" />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="ws-locale">{t("st.wsLocale")}</Label>
              <Select
                value={activeOrg.locale}
                onValueChange={(v) => {
                  if (!isAdmin) return;
                  // This control is labeled "Interface language" — it must
                  // actually switch the UI language, not just persist the org
                  // default for new members.
                  if (v === "ar" || v === "en") setLang(v);
                  update.mutate({ locale: v });
                }}
                disabled={!isAdmin}
              >
                <SelectTrigger id="ws-locale" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ar">{t("st.localeAr")}</SelectItem>
                  <SelectItem value="en">{t("st.localeEn")}</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="ws-desc">{t("st.wsDescription")}</Label>
            <Textarea id="ws-desc" value={description} onChange={(e) => setDescription(e.target.value)} disabled={!isAdmin} rows={3} placeholder={t("st.wsDescriptionPh")} />
          </div>
          {isAdmin ? (
            <Button type="submit" disabled={update.isPending || !name.trim()}>
              {update.isPending ? t("common.loading") : t("st.save")}
            </Button>
          ) : (
            <p className="text-xs text-muted-foreground">{t("st.viewerNote")}</p>
          )}
        </form>
      </SectionCard>

      <SectionCard title={t("st.identity")}>
        <dl className="flex flex-col gap-4 text-sm">
          <div>
            <dt className="text-xs text-muted-foreground">{t("st.identity")}</dt>
            <dd dir="ltr" className="mt-0.5 text-start font-medium tabular-nums">{activeOrg.slug}</dd>
          </div>
          {/* Row dividers are CSS borders on the div groups (not <Separator/>):
              a decorative Separator renders role="none", which is not a legal
              <dl> child (axe definition-list). HTML validity > primitive
              dogma — same precedent as count chips inside <button>. */}
          <div className="border-t border-border/70 pt-4">
            <dt className="text-xs text-muted-foreground">{t("st.planLabel")}</dt>
            <dd className="mt-1">
              <Badge variant="secondary">{lang === "ar" ? plan.nameAr : plan.nameEn}</Badge>
            </dd>
          </div>
          <div className="border-t border-border/70 pt-4">
            <dt className="text-xs text-muted-foreground">{t("st.timezoneLabel")}</dt>
            <dd className="mt-0.5 font-medium">{t("st.timezoneValue")}</dd>
            <dd className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
              <Building2 className="size-3.5" />
              {t("st.tzNote")}
            </dd>
          </div>
        </dl>
      </SectionCard>
    </div>
  );
}

/* ─────────────────────────── Team ─────────────────────────── */

function TeamTab() {
  const { t, lang } = useI18n();
  const user = useApp((s) => s.user);
  const activeRole = useApp((s) => s.activeRole);
  const qc = useQueryClient();
  const isAdmin = can(activeRole, "ADMIN");
  // F-17: modifying ADMIN rows (role change) is OWNER-only — mirrored from the
  // server guard in /api/team/role; the UI keeps the two surfaces in sync.
  const isOwner = can(activeRole, "OWNER");

  const teamQ = useQuery({ queryKey: ["team"], queryFn: () => api.team.list() });

  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<Role>("SUPPORT_AGENT");
  // One-time raw token from the invite POST (hash-at-rest): the list endpoint
  // only carries a display prefix, so this state is the sole copy-link source.
  const [invited, setInvited] = useState<(InviteDTO & { token: string }) | null>(null);
  // The email input is not inside a native-validated form, so gate the send
  // button on a real shape instead of just non-emptiness — and show the
  // problem inline (aria-invalid + destructive hint) while typing, instead of
  // leaving a disabled button with no explanation.
  const inviteEmailOk = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(inviteEmail.trim());
  const inviteEmailBad = inviteEmail.trim().length > 0 && !inviteEmailOk;

  const invalidate = () => qc.invalidateQueries({ queryKey: ["team"] });

  const invite = useMutation({
    mutationFn: () => api.team.invite(inviteEmail.trim(), inviteRole),
    onSuccess: (res) => {
      setInvited(res.invite);
      toast.success(t("common.success"), { description: t("st.inviteToast") });
      invalidate();
    },
    onError: (err) => toast.error(t("common.error"), { description: errorMessage(err) }),
  });

  const setRole = useMutation({
    mutationFn: ({ membershipId, role }: { membershipId: string; role: string }) => api.team.setRole(membershipId, role),
    onSuccess: () => {
      toast.success(t("common.success"), { description: t("st.roleChangedToast") });
      invalidate();
    },
    onError: (err) => toast.error(t("common.error"), { description: errorMessage(err) }),
  });

  const remove = useMutation({
    mutationFn: (membershipId: string) => api.team.remove(membershipId),
    onSuccess: () => {
      toast.success(t("common.success"), { description: t("st.removedToast") });
      invalidate();
    },
    onError: (err) => toast.error(t("common.error"), { description: errorMessage(err) }),
  });

  // F-16: ownership transfer — target becomes OWNER, current owner becomes
  // ADMIN. ["me"] is invalidated alongside the team list: the caller's own
  // role just changed, and nav gating/deep-link guards re-derive from it.
  const transfer = useMutation({
    mutationFn: (membershipId: string) => api.team.transferOwnership(membershipId),
    onSuccess: () => {
      toast.success(t("common.success"), { description: t("st.transferToast") });
      invalidate();
      qc.invalidateQueries({ queryKey: ["me"] });
    },
    onError: (err) => toast.error(t("common.error"), { description: errorMessage(err) }),
  });

  const revoke = useMutation({
    mutationFn: (inviteId: string) => api.team.revokeInvite(inviteId),
    onSuccess: () => {
      toast.success(t("common.success"), { description: t("st.revokeToast") });
      invalidate();
    },
    onError: (err) => toast.error(t("common.error"), { description: errorMessage(err) }),
  });

  const inviteLink = invited && typeof window !== "undefined" ? `${window.location.origin}/login?invite=${invited.token}` : "";

  const closeInvite = (open: boolean) => {
    setInviteOpen(open);
    if (!open) {
      setInvited(null);
      setInviteEmail("");
      setInviteRole("SUPPORT_AGENT");
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <SectionCard
        title={t("st.tabTeam")}
        // Scope disclaimer: org roles are per-workspace — Wasil platform
        // administration (isPlatformAdmin) is separate staff access.
        subtitle={t("st.rolesScopeHint")}
        contentClassName="p-0"
        // The invite API is ADMIN-only — below ADMIN the entry point is hidden
        // entirely (not just disabled) so members never see a dead button.
        actions={
          isAdmin ? (
          <Dialog open={inviteOpen} onOpenChange={closeInvite}>
            <DialogTrigger asChild>
              <Button size="sm" className="min-h-11 sm:min-h-8">
                <UserPlus className="size-4" aria-hidden />
                {t("st.invite")}
              </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-md">
              {invited ? (
                <>
                  <DialogHeader>
                    <DialogTitle>{t("st.inviteLinkTitle")}</DialogTitle>
                    <DialogDescription>{t("st.inviteLinkHint")}</DialogDescription>
                  </DialogHeader>
                  <div className="flex items-center gap-2">
                    <code dir="ltr" className="scroll-slim min-w-0 flex-1 overflow-x-auto rounded-md bg-muted px-3 py-2 text-xs">
                      {inviteLink}
                    </code>
                    <Button
                      variant="outline"
                      size="icon"
                      className="size-11 sm:size-9"
                      aria-label={t("common.copy")}
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(inviteLink);
                          toast.success(t("common.success"), { description: t("common.copied") });
                        } catch {
                          toast.error(t("common.error"), { description: t("agents.clipboardFail") });
                        }
                      }}
                    >
                      <Copy className="size-4" />
                    </Button>
                  </div>
                  <DialogFooter>
                    <Button onClick={() => closeInvite(false)}>{t("st.inviteDone")}</Button>
                  </DialogFooter>
                </>
              ) : (
                <>
                  <DialogHeader>
                    <DialogTitle>{t("st.inviteTitle")}</DialogTitle>
                    <DialogDescription>{t("st.inviteDesc")}</DialogDescription>
                  </DialogHeader>
                  {/* Form so Enter submits — the send button alone ignored it. */}
                  {/* noValidate: the inline destructive hint below is the single
                      error surface — the browser bubble would be English-only
                      on an Arabic-first UI and duplicate the same message. */}
                  <form
                    className="flex flex-col gap-3"
                    noValidate
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!inviteEmailOk || invite.isPending) return;
                      invite.mutate();
                    }}
                  >
                    <div className="flex flex-col gap-1.5">
                      <Label htmlFor="inv-email">{t("st.inviteEmail")}</Label>
                      <Input
                        id="inv-email"
                        dir="ltr"
                        type="email"
                        value={inviteEmail}
                        onChange={(e) => setInviteEmail(e.target.value)}
                        placeholder="name@company.sa"
                        className="text-start"
                        aria-invalid={inviteEmailBad || undefined}
                        aria-describedby={inviteEmailBad ? "inv-email-error" : undefined}
                      />
                      {inviteEmailBad ? (
                        <p id="inv-email-error" className="text-xs text-destructive">
                          {t("settingsfix.emailInvalid")}
                        </p>
                      ) : null}
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <Label htmlFor="inv-role">{t("st.inviteRole")}</Label>
                      <Select value={inviteRole} onValueChange={(v) => setInviteRole(v as Role)}>
                        <SelectTrigger id="inv-role" className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {ASSIGNABLE.map((r) => (
                            <SelectItem key={r} value={r}>
                              {t(ROLE_LABEL[r])}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <DialogFooter>
                      <Button type="button" variant="outline" onClick={() => closeInvite(false)}>{t("common.cancel")}</Button>
                      <Button type="submit" disabled={invite.isPending || !inviteEmailOk}>
                        {invite.isPending ? t("common.loading") : t("st.inviteSend")}
                      </Button>
                    </DialogFooter>
                  </form>
                </>
              )}
            </DialogContent>
          </Dialog>
          ) : undefined
        }
      >
        {teamQ.isLoading ? (
          <div className="flex flex-col gap-3 p-4">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="flex items-center gap-3">
                <Skeleton className="size-9 rounded-full" />
                <Skeleton className="h-4 flex-1" />
                <Skeleton className="h-6 w-24" />
              </div>
            ))}
          </div>
        ) : teamQ.isError ? (
          // DS-03 rule: query-level failure renders the shared ErrRetry.
          <ErrRetry onRetry={() => teamQ.refetch()} errorMessage={errorMessage(teamQ.error)} />
        ) : (
          <div className="scroll-slim overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("st.colMember")}</TableHead>
                  <TableHead>{t("st.colRole")}</TableHead>
                  <TableHead className="text-end">{t("st.colActions")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(teamQ.data?.members ?? []).map((m: TeamMemberDTO) => (
                  <TableRow key={m.id}>
                    <TableCell>
                      <div className="flex items-center gap-3">
                        <Avatar name={m.name} />
                        <div className="min-w-0">
                          <div className="truncate text-sm font-medium" dir="auto">{m.name}</div>
                          <div dir="ltr" className="truncate text-xs text-muted-foreground text-start">{m.email}</div>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell>
                      <Select
                        value={m.role}
                        onValueChange={(v) => setRole.mutate({ membershipId: m.id, role: v })}
                        // OWNER rows are immutable; your own row is locked too —
                        // demoting yourself strips your permissions mid-session
                        // with no one guaranteed able to undo it (also enforced
                        // server-side by team/role). ADMIN rows are OWNER-only
                        // to modify (F-17 peer-admin guard, enforced server-side).
                        disabled={
                          !isAdmin ||
                          m.role === "OWNER" ||
                          m.userId === user?.id ||
                          (m.role === "ADMIN" && !isOwner)
                        }
                      >
                        {/* size="sm": in-table control — matches the leads and
                            inbox tables so every in-row select is the same height. */}
                        <SelectTrigger size="sm" className="w-36">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {m.role === "OWNER" ? <SelectItem value="OWNER">{t("st.roleOwner")}</SelectItem> : null}
                          {ASSIGNABLE.map((r) => (
                            <SelectItem key={r} value={r}>
                              {t(ROLE_LABEL[r])}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </TableCell>
                    <TableCell className="text-end">
                      <div className="flex items-center justify-end gap-1">
                        {isOwner && m.role !== "OWNER" && m.userId !== user?.id ? (
                          <AlertDialog>
                            <AlertDialogTrigger asChild>
                              <Button
                                variant="ghost"
                                size="icon"
                                className="size-11 text-muted-foreground hover:text-primary sm:size-9"
                                aria-label={t("st.transferAction")}
                                title={t("st.transferAction")}
                              >
                                <KeyRound className="size-4" aria-hidden />
                              </Button>
                            </AlertDialogTrigger>
                            <AlertDialogContent>
                              <AlertDialogHeader>
                                <AlertDialogTitle>{t("st.transferTitle", { name: m.name })}</AlertDialogTitle>
                                <AlertDialogDescription>{t("st.transferDesc")}</AlertDialogDescription>
                              </AlertDialogHeader>
                              <AlertDialogFooter>
                                <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
                                <AlertDialogAction
                                  disabled={transfer.isPending}
                                  onClick={() => transfer.mutate(m.id)}
                                >
                                  {transfer.isPending ? <Spinner /> : null}
                                  {t("common.confirm")}
                                </AlertDialogAction>
                              </AlertDialogFooter>
                            </AlertDialogContent>
                          </AlertDialog>
                        ) : null}
                        {isAdmin && m.role !== "OWNER" && m.userId !== user?.id ? (
                        <AlertDialog>
                          <AlertDialogTrigger asChild>
                            <Button variant="ghost" size="icon" className="size-11 text-muted-foreground hover:text-destructive sm:size-9" aria-label={t("st.removeMember")}>
                              <Trash2 className="size-4" aria-hidden />
                            </Button>
                          </AlertDialogTrigger>
                          <AlertDialogContent>
                            <AlertDialogHeader>
                              <AlertDialogTitle>{t("st.removeMemberTitle", { name: m.name })}</AlertDialogTitle>
                              <AlertDialogDescription>{t("st.removeMemberDesc")}</AlertDialogDescription>
                            </AlertDialogHeader>
                            <AlertDialogFooter>
                              <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
                              <AlertDialogAction
                                className={destructiveDialogAction}
                                disabled={remove.isPending}
                                onClick={() => remove.mutate(m.id)}
                              >
                                {remove.isPending ? <Spinner /> : null}
                                {t("common.confirm")}
                              </AlertDialogAction>
                            </AlertDialogFooter>
                          </AlertDialogContent>
                        </AlertDialog>
                      ) : null}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </SectionCard>

      {/* Pending invites */}
      <SectionCard title={t("st.pending")}>
        {teamQ.isLoading ? (
          <Skeleton className="h-16 w-full rounded-lg" />
        ) : !teamQ.data?.invites.length ? (
          <EmptyState compact icon={UserPlus} title={t("st.noInvites")} />
        ) : (
          <ul className="divide-y">
            {teamQ.data.invites.map((inv) => {
              return (
              <li key={inv.id} className="flex items-center justify-between gap-3 py-2.5">
                <div className="flex min-w-0 items-center gap-3">
                  <Avatar name={inv.email} size={32} />
                  <div className="min-w-0">
                    <div dir="ltr" className="truncate text-sm text-start">{inv.email}</div>
                    <div className="flex items-center gap-2 text-xs text-muted-foreground">
                      {t(ROLE_LABEL[inv.role])}
                      {inv.expired ? (
                        <Badge variant="outline" className="px-1.5 py-0 text-3xs text-muted-foreground">
                          {t("st.expired")}
                        </Badge>
                      ) : null}
                    </div>
                    {inv.expiresAt ? (
                      <div className="mt-0.5 text-xs tabular-nums text-muted-foreground">
                        {t("st.inviteExpiresOn", { date: fmtDate(inv.expiresAt, lang) })}
                      </div>
                    ) : null}
                  </div>
                </div>
                {isAdmin ? (
                  <AlertDialog>
                    <AlertDialogTrigger asChild>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-muted-foreground hover:text-destructive"
                        disabled={revoke.isPending}
                      >
                        <X className="size-3.5" aria-hidden />
                        {t("st.revoke")}
                      </Button>
                    </AlertDialogTrigger>
                    <AlertDialogContent>
                      <AlertDialogHeader>
                        <AlertDialogTitle>{t("settingsfix.revokeTitle")}</AlertDialogTitle>
                        <AlertDialogDescription>{t("settingsfix.revokeDesc")}</AlertDialogDescription>
                      </AlertDialogHeader>
                      <AlertDialogFooter>
                        <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
                        <AlertDialogAction
                          className={destructiveDialogAction}
                          disabled={revoke.isPending}
                          onClick={() => revoke.mutate(inv.id)}
                        >
                          {revoke.isPending ? <Spinner /> : null}
                          {t("common.confirm")}
                        </AlertDialogAction>
                      </AlertDialogFooter>
                    </AlertDialogContent>
                  </AlertDialog>
                ) : null}
              </li>
              );
            })}
          </ul>
        )}
      </SectionCard>
    </div>
  );
}

/* ─────────────────────────── Data & privacy ─────────────────────────── */

function DataTab() {
  const { t } = useI18n();
  const activeOrg = useApp((s) => s.activeOrg);
  const activeRole = useApp((s) => s.activeRole);
  const setActiveOrg = useApp((s) => s.setActiveOrg);
  const qc = useQueryClient();
  const isAdmin = can(activeRole, "ADMIN");
  // Server enforces OWNER for org deletion — gating the UI on ADMIN would let
  // non-owners reach an enabled danger zone that always 403s.
  const isOwner = activeRole === "OWNER";
  const [confirmName, setConfirmName] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [dangerOpen, setDangerOpen] = useState(false);

  const update = useMutation({
    mutationFn: (data: Parameters<typeof api.org.update>[0]) => api.org.update(data),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ["me"] });
      toast.success(t("common.success"), { description: t("st.savedToast") });
      if (res.org) setActiveOrg(res.org, activeRole);
    },
    onError: (err) => toast.error(t("common.error"), { description: errorMessage(err) }),
  });

  const exportAll = useMutation({
    mutationFn: () => api.data.exportAll(),
    onSuccess: (res) => {
      const blob = new Blob([res.json], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "wasil-export.json";
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast.success(t("common.success"), { description: t("st.exportToast") });
    },
    onError: (err) => toast.error(t("common.error"), { description: errorMessage(err) }),
  });

  const deleteAll = useMutation({
    // The typed confirmation AND the session password must be transmitted —
    // the server rejects an empty body with 400 before any role check.
    mutationFn: ({ name, password }: { name: string; password: string }) =>
      api.data.deleteAll(name, password),
    onSuccess: () => {
      toast.success(t("common.success"), { description: t("st.dangerToast") });
      setConfirmName("");
      setConfirmPassword("");
      setDangerOpen(false);
      qc.invalidateQueries();
    },
    onError: (err) => toast.error(t("common.error"), { description: errorMessage(err) }),
  });

  if (!activeOrg) return null;

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {/* Retention */}
      <SectionCard title={t("st.retention")}>
        <div className="flex max-w-xs flex-col gap-1.5">
          <Label htmlFor="retention">{t("st.retention")}</Label>
          <Select
            value={String(activeOrg.dataRetentionDays)}
            onValueChange={(v) => isAdmin && update.mutate({ dataRetentionDays: Number(v) })}
            disabled={!isAdmin}
          >
            <SelectTrigger id="retention" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {RETENTION_OPTIONS.map((d) => (
                <SelectItem key={d} value={String(d)}>
                  {t("st.retentionDays", { days: d })}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">{t("st.retentionHint")}</p>
        </div>
        <p className="mt-6 flex items-start gap-1.5 text-xs leading-relaxed text-muted-foreground">
          <ShieldCheck className="mt-0.5 size-3.5 shrink-0" />
          {t("st.pdpl")}
        </p>
      </SectionCard>

      {/* Export */}
      <SectionCard title={t("st.exportTitle")} subtitle={t("st.exportDesc")}>
        {isAdmin ? (
          <Button disabled={exportAll.isPending} onClick={() => exportAll.mutate()}>
            <Download className="size-4" aria-hidden />
            {exportAll.isPending ? t("common.loading") : t("st.exportBtn")}
          </Button>
        ) : (
          // The export API is ADMIN-only (/api/data/export) — disable with an
          // explanatory tooltip. Disabled buttons drop pointer events, so the
          // trigger sits in a tabIndex={-1} span — not a keyboard stop (same
          // pattern as billing-view).
          <Tooltip>
            <TooltipTrigger asChild>
              <span tabIndex={-1} className="inline-block rounded-md">
                <Button disabled>
                  <Download className="size-4" aria-hidden />
                  {t("st.exportBtn")}
                </Button>
              </span>
            </TooltipTrigger>
            <TooltipContent>{t("settingsfix.needsAdmin")}</TooltipContent>
          </Tooltip>
        )}
        <p className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground">
          <DatabaseBackup className="size-3.5" />
          wasil-export.json
        </p>
      </SectionCard>

      {/* Danger zone */}
      <section className="rounded-xl border border-destructive/30 bg-destructive/10 lg:col-span-2">
        <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-sm font-semibold text-destructive">{t("st.dangerTitle")}</h2>
            <p className="mt-1 max-w-xl text-sm text-muted-foreground">{t("st.dangerDesc")}</p>
          </div>
          <AlertDialog
            open={dangerOpen}
            onOpenChange={(o) => {
              setDangerOpen(o);
              // Reset on EVERY close (ESC/overlay included, not just Cancel):
              // reopening must never show the org name pre-typed with the
              // destructive button already armed.
              if (!o) {
                setConfirmName("");
                setConfirmPassword("");
              }
            }}
          >
            <AlertDialogTrigger asChild>
              <Button variant="destructive" disabled={!isOwner}>
                <Trash2 className="size-4" aria-hidden />
                {t("st.dangerConfirm")}
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>{t("st.dangerTitle")}</AlertDialogTitle>
                <AlertDialogDescription>{t("st.dangerDesc")}</AlertDialogDescription>
              </AlertDialogHeader>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="danger-confirm">{t("st.dangerType")}</Label>
                <Input
                  id="danger-confirm"
                  value={confirmName}
                  onChange={(e) => setConfirmName(e.target.value)}
                  placeholder={activeOrg.name}
                  autoComplete="off"
                />
                <Label htmlFor="danger-password">{t("st.dangerPassword")}</Label>
                <Input
                  id="danger-password"
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  autoComplete="current-password"
                />
                {!isOwner && <p className="text-xs text-destructive">{t("st.dangerOwnerOnly")}</p>}
              </div>
              <AlertDialogFooter>
                <AlertDialogCancel
                  onClick={() => {
                    setConfirmName("");
                    setConfirmPassword("");
                  }}
                >
                  {t("common.cancel")}
                </AlertDialogCancel>
                <AlertDialogAction
                  className={destructiveDialogAction}
                  disabled={
                    !isOwner ||
                    confirmName !== activeOrg.name ||
                    !confirmPassword ||
                    deleteAll.isPending
                  }
                  onClick={(e) => {
                    e.preventDefault();
                    deleteAll.mutate({ name: confirmName, password: confirmPassword });
                  }}
                >
                  {deleteAll.isPending ? t("common.loading") : t("st.dangerConfirm")}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>
      </section>
    </div>
  );
}

/* ─────────────────────────── Integrations ─────────────────────────── */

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
          <Copy className="size-4" aria-hidden />
        </Button>
        <Button variant="ghost" size="icon" className="size-11 sm:size-9" aria-label={t("common.close")} onClick={onDismiss}>
          <X className="size-4" aria-hidden />
        </Button>
      </div>
      <p className="mt-2 flex items-center gap-1.5 text-xs font-medium text-primary">
        <AlertTriangle className="size-3.5 shrink-0" aria-hidden />
        {hint}
      </p>
    </div>
  );
}

function IntegrationsTab() {
  const { t, lang } = useI18n();
  const qc = useQueryClient();

  const keysQ = useQuery({ queryKey: ["apiKeys"], queryFn: () => api.apiKeys.list() });
  const webhooksQ = useQuery({ queryKey: ["webhooks"], queryFn: () => api.webhooks.list() });

  /* API keys */
  const [keyName, setKeyName] = useState("");
  const [keySecret, setKeySecret] = useState<string | null>(null);

  const createKey = useMutation({
    mutationFn: () => api.apiKeys.create(keyName.trim()),
    onSuccess: (res) => {
      setKeySecret(res.secret);
      setKeyName("");
      qc.invalidateQueries({ queryKey: ["apiKeys"] });
    },
    onError: (err) => toast.error(t("common.error"), { description: errorMessage(err) }),
  });

  const revokeKey = useMutation({
    mutationFn: (id: string) => api.apiKeys.revoke(id),
    // Optimistic-ish: dim the row immediately; rollback + refetch on failure.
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
    <div className="flex flex-col gap-4">
      {/* API keys */}
      <SectionCard title={t("integrations.apiKeysTitle")} subtitle={t("integrations.apiKeysSub")}>
        <div className="flex flex-col gap-4">
          <form
            className="flex flex-col gap-2 sm:flex-row sm:items-end"
            onSubmit={(e) => {
              e.preventDefault();
              if (!keyName.trim()) return;
              createKey.mutate();
            }}
          >
            <div className="flex flex-1 flex-col gap-1.5">
              <Label htmlFor="apikey-name">{t("integrations.keyName")}</Label>
              <Input
                id="apikey-name"
                value={keyName}
                onChange={(e) => setKeyName(e.target.value)}
                placeholder={t("integrations.keyNamePh")}
                maxLength={80}
                autoComplete="off"
              />
            </div>
            <Button type="submit" disabled={createKey.isPending || !keyName.trim()}>
              {createKey.isPending ? <Spinner /> : <KeyRound className="size-4" aria-hidden />}
              {t("integrations.createKey")}
            </Button>
          </form>

          {keySecret ? (
            <SecretOnceBox value={keySecret} hint={t("integrations.secretOnce")} onDismiss={() => setKeySecret(null)} />
          ) : null}

          {keysQ.isLoading ? (
            <div className="flex flex-col gap-3">
              {Array.from({ length: 2 }).map((_, i) => (
                <div key={i} className="flex flex-col gap-1.5">
                  <Skeleton className="h-4 w-40" />
                  <Skeleton className="h-3 w-64" />
                </div>
              ))}
            </div>
          ) : keysQ.isError ? (
            // DS-03 rule: query-level failure renders the shared ErrRetry.
            <ErrRetry onRetry={() => keysQ.refetch()} errorMessage={errorMessage(keysQ.error)} className="py-6" />
          ) : !keysQ.data?.keys.length ? (
            <EmptyState compact icon={KeyRound} title={t("integrations.noKeys")} />
          ) : (
            <ul className="divide-y">
              {keysQ.data.keys.map((k) => {
                const revoked = !!k.revokedAt;
                return (
                  <li key={k.id} className={cn("flex flex-col gap-2 py-3 first:pt-0 sm:flex-row sm:items-center sm:justify-between", revoked && "opacity-60")}>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate text-sm font-medium" dir="auto">{k.name}</span>
                        {revoked ? (
                          <Badge variant="outline" className="text-muted-foreground">
                            {t("integrations.revoked")}
                          </Badge>
                        ) : null}
                      </div>
                      <div dir="ltr" className="mt-0.5 text-start font-mono text-xs text-muted-foreground">
                        {k.prefix}••••••••
                      </div>
                      <div className="mt-0.5 text-xs text-muted-foreground">
                        {fmtDate(k.createdAt, lang)}
                        {" · "}
                        {k.lastUsedAt ? `${t("integrations.lastUsed")} ${fmtRelative(k.lastUsedAt, lang)}` : t("integrations.neverUsed")}
                      </div>
                    </div>
                    {!revoked ? (
                      <AlertDialog>
                        <AlertDialogTrigger asChild>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="self-start text-muted-foreground hover:text-destructive sm:self-auto"
                          >
                            <X className="size-3.5" aria-hidden />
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
                  </li>
                );
              })}
            </ul>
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
                <Webhook className="size-4" aria-hidden />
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
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label id="wh-events-label">
                    {t("integrations.events")}
                  </Label>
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
                    {createWebhook.isPending ? t("common.loading") : t("common.create")}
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
            <ul className="divide-y">
              {webhooksQ.data.webhooks.map((w) => (
                <li key={w.id} className="flex flex-col gap-3 py-3 first:pt-0 lg:flex-row lg:items-center lg:justify-between">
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
                    <div className="flex items-center gap-1.5">
                      <Switch
                        id={`wh-active-${w.id}`}
                        checked={w.active}
                        onCheckedChange={(v) => toggleWebhook.mutate({ id: w.id, active: v })}
                      />
                      <Label htmlFor={`wh-active-${w.id}`} className="text-xs font-normal text-muted-foreground">
                        {w.active ? t("integrations.active") : t("integrations.inactive")}
                      </Label>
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
                    <div className="flex items-center gap-1">
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-11 text-muted-foreground hover:text-foreground sm:size-9"
                        onClick={() => openEditWebhook(w)}
                        aria-label={t("integrations.editWebhook")}
                      >
                        <Pencil className="size-4" aria-hidden />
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
                          <Zap className="size-3.5" aria-hidden />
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
                            <Trash2 className="size-4" aria-hidden />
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
                </li>
              ))}
            </ul>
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
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label id="wh-edit-events-label">{t("integrations.events")}</Label>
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
                {editWebhook.isPending ? t("common.loading") : t("common.save")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/* ─────────────────────────── Audit log ─────────────────────────── */

function auditLabel(action: string, t: (k: string) => string): string {
  const label = t(`st.audit.${action}`);
  return label.startsWith("st.audit.") ? action : label;
}

function truncate(s: string, n = 28): string {
  return s.length > n ? `${s.slice(0, n)}…` : s;
}

function AuditTab() {
  const { t, lang } = useI18n();
  const activeRole = useApp((s) => s.activeRole);
  const isAdmin = can(activeRole, "ADMIN");
  // The audit API is ADMIN-only — below ADMIN render a locked panel and keep
  // the query disabled instead of firing a request that always 403s.
  const auditQ = useQuery({ queryKey: ["audit"], queryFn: () => api.audit.list(100), enabled: isAdmin });

  if (!isAdmin) {
    return (
      <SectionCard title={t("st.tabAudit")}>
        <div className="flex items-center gap-2.5 rounded-lg border border-dashed bg-muted/40 p-4 text-sm text-muted-foreground">
          <Lock className="size-4 shrink-0" aria-hidden />
          <span>{t("settingsfix.auditLocked")}</span>
        </div>
      </SectionCard>
    );
  }

  return (
    <SectionCard title={t("st.tabAudit")} contentClassName="p-0">
      {auditQ.isLoading ? (
        <div className="flex flex-col gap-3 p-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-8 w-full" />
          ))}
        </div>
      ) : auditQ.isError ? (
        // DS-03 rule: query-level failure renders the shared ErrRetry.
        <ErrRetry onRetry={() => auditQ.refetch()} errorMessage={errorMessage(auditQ.error)} />
      ) : !auditQ.data?.length ? (
        <EmptyState compact title={t("st.emptyAudit")} />
      ) : (
        <div className="scroll-slim max-h-96 overflow-y-auto">
          <Table>
            <TableHeader className="sticky top-0 bg-card">
              <TableRow>
                <TableHead>{t("st.colEvent")}</TableHead>
                <TableHead>{t("st.colActor")}</TableHead>
                <TableHead>{t("st.colRef")}</TableHead>
                <TableHead className="text-end">{t("st.colTime")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {auditQ.data.map((a) => (
                <TableRow key={a.id}>
                  <TableCell className="text-sm font-medium">{auditLabel(a.action, t)}</TableCell>
                  <TableCell className="max-w-40 truncate text-sm text-muted-foreground" title={a.actorRef || undefined}>
                    {/* actorRef is an email — pin LTR so Arabic local parts don't scramble */}
                    {a.actorRef ? <span dir="ltr">{a.actorRef}</span> : t("st.actorSystem")}
                  </TableCell>
                  <TableCell dir="ltr" className="max-w-44 truncate text-end text-xs tabular-nums text-muted-foreground">
                    {a.resourceRef ? truncate(a.resourceRef) : "—"}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-end text-xs tabular-nums text-muted-foreground">
                    {fmtDateTime(a.occurredAt, lang)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </SectionCard>
  );
}

/* ─────────────────────────── Security (T1) ─────────────────────────── */

function SecurityTab() {
  const { t, lang } = useI18n();
  const user = useApp((s) => s.user);
  const qc = useQueryClient();

  // Password change form
  const [cur, setCur] = useState("");
  const [nw, setNw] = useState("");
  const [cf, setCf] = useState("");
  const [pwBusy, setPwBusy] = useState(false);
  const [pwError, setPwError] = useState<string | null>(null);
  // Which field the error belongs to — short → new, mismatch → confirm,
  // server errors (wrong current password) stay form-wide (ISSUE-073 pattern).
  const [pwField, setPwField] = useState<"cur" | "nw" | "cf" | null>(null);

  // 2FA state
  const [setupOpen, setSetupOpen] = useState(false);
  const [disableOpen, setDisableOpen] = useState(false);
  const [setup, setSetup] = useState<{ secret: string; uri: string } | null>(null);
  const [code, setCode] = useState("");
  const [twoFaBusy, setTwoFaBusy] = useState(false);
  const [twoFaError, setTwoFaError] = useState<string | null>(null);
  const [twoFaPw, setTwoFaPw] = useState(""); // FN-3: password re-auth for enable
  const [resendBusy, setResendBusy] = useState(false);

  const twoFaEnabled = !!user?.twoFactorEnabled;

  // Signed-in devices (ISSUE-046): list + revoke user sessions.
  const sessionsQ = useQuery({ queryKey: ["sessions"], queryFn: () => api.auth.sessionsList() });
  const revokeM = useMutation({
    mutationFn: (id: string) => api.auth.sessionRevoke(id),
    onSuccess: async () => {
      toast.success(t("common.success"), { description: t("authfix.sessRevoked") });
      await qc.invalidateQueries({ queryKey: ["sessions"] });
    },
    onError: (err) => toast.error(t("common.error"), { description: errorMessage(err) }),
  });
  const sessions = sessionsQ.data?.sessions ?? [];

  const submitPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwError(null);
    setPwField(null);
    if (nw.length < 8) {
      setPwError(t("authfix.pwShort"));
      setPwField("nw");
      return;
    }
    if (nw !== cf) {
      setPwError(t("authfix.pwMismatch"));
      setPwField("cf");
      return;
    }
    setPwBusy(true);
    try {
      await api.auth.changePassword(cur, nw);
      setCur("");
      setNw("");
      setCf("");
      toast.success(t("common.success"), { description: t("authfix.pwUpdated") });
      await qc.invalidateQueries({ queryKey: ["me"] });
    } catch (err) {
      setPwError(errorMessage(err));
    } finally {
      setPwBusy(false);
    }
  };

  const startSetup = async () => {
    setTwoFaError(null);
    setTwoFaBusy(true);
    try {
      const r = await api.auth.twoFa({ action: "setup" });
      setSetup({ secret: r.secret ?? "", uri: r.uri ?? "" });
      setCode("");
      setSetupOpen(true);
    } catch (err) {
      setTwoFaError(errorMessage(err));
    } finally {
      setTwoFaBusy(false);
    }
  };

  const confirmEnable = async () => {
    if (!setup) return;
    setTwoFaError(null);
    if (!twoFaPw) {
      setTwoFaError(t("authfix.pwRequired"));
      return;
    }
    setTwoFaBusy(true);
    try {
      // Audit r2 (FN-3): enable re-auths with the password — a hijacked
      // session cannot bolt an attacker TOTP secret onto the account.
      await api.auth.twoFa({ action: "enable", secret: setup.secret, code: code.trim(), currentPassword: twoFaPw });
      setSetupOpen(false);
      setSetup(null);
      setCode("");
      setTwoFaPw("");
      toast.success(t("common.success"), { description: t("authfix.twoFaEnabled") });
      await qc.invalidateQueries({ queryKey: ["me"] });
    } catch (err) {
      setTwoFaError(errorMessage(err));
    } finally {
      setTwoFaBusy(false);
    }
  };

  const confirmDisable = async () => {
    setTwoFaError(null);
    setTwoFaBusy(true);
    try {
      await api.auth.twoFa({ action: "disable", code: code.trim() });
      setDisableOpen(false);
      setCode("");
      toast.success(t("common.success"), { description: t("authfix.twoFaDisabled") });
      await qc.invalidateQueries({ queryKey: ["me"] });
    } catch (err) {
      setTwoFaError(errorMessage(err));
    } finally {
      setTwoFaBusy(false);
    }
  };

  const resendVerification = async () => {
    setResendBusy(true);
    try {
      await api.auth.resendVerification();
      toast.success(t("common.success"), { description: t("authfix.verifyResent") });
    } catch (err) {
      toast.error(t("common.error"), { description: errorMessage(err) });
    } finally {
      setResendBusy(false);
    }
  };

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {user && !user.emailVerified && (
        <SectionCard title={t("authfix.verifyTitle")} className="lg:col-span-2">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
              <p className="text-sm text-muted-foreground">{t("authfix.verifyDesc")}</p>
            </div>
            <Button variant="outline" size="sm" disabled={resendBusy} onClick={resendVerification} className="shrink-0">
              {resendBusy ? <Spinner className="size-3.5" /> : <MailCheck className="size-3.5" />}
              {t("authfix.verifyResend")}
            </Button>
          </div>
        </SectionCard>
      )}

      <SectionCard title={t("authfix.pwTitle")}>
        <form onSubmit={submitPassword} className="flex flex-col gap-4">
          {/* Field grammar (ISSUE-073/D24): data-invalid on the Field pairs with
              aria-invalid on the control; FieldError owns role="alert" and the
              describedby id. Short → new field, mismatch → confirm field,
              server errors stay form-wide (Alert below). */}
          <FieldGroup className="gap-4">
            <Field data-invalid={pwField === "cur"}>
              <FieldLabel htmlFor="sec-pw-cur">{t("authfix.pwCurrent")}</FieldLabel>
              <Input id="sec-pw-cur" type="password" dir="ltr" autoComplete="current-password" required value={cur} onChange={(e) => setCur(e.target.value)} className="text-start" />
            </Field>
            <Field data-invalid={pwField === "nw"}>
              <FieldLabel htmlFor="sec-pw-new">{t("authfix.pwNew")}</FieldLabel>
              <Input
                id="sec-pw-new"
                type="password"
                dir="ltr"
                autoComplete="new-password"
                required
                minLength={8}
                value={nw}
                onChange={(e) => setNw(e.target.value)}
                className="text-start"
                aria-invalid={pwField === "nw" || undefined}
                aria-describedby={pwError && pwField === "nw" ? "sec-pw-new-error" : undefined}
              />
              {pwError && pwField === "nw" ? <FieldError id="sec-pw-new-error">{pwError}</FieldError> : null}
            </Field>
            <Field data-invalid={pwField === "cf"}>
              <FieldLabel htmlFor="sec-pw-cf">{t("authfix.pwConfirm")}</FieldLabel>
              <Input
                id="sec-pw-cf"
                type="password"
                dir="ltr"
                autoComplete="new-password"
                required
                minLength={8}
                value={cf}
                onChange={(e) => setCf(e.target.value)}
                className="text-start"
                aria-invalid={pwField === "cf" || undefined}
                aria-describedby={pwError && pwField === "cf" ? "sec-pw-cf-error" : undefined}
              />
              {pwError && pwField === "cf" ? <FieldError id="sec-pw-cf-error">{pwError}</FieldError> : null}
            </Field>
          </FieldGroup>
          {pwError && pwField === null && (
            <Alert variant="destructive">
              <AlertTriangle aria-hidden />
              <AlertDescription>{pwError}</AlertDescription>
            </Alert>
          )}
          <Button type="submit" disabled={pwBusy} className="w-full sm:w-auto">
            {pwBusy && <Spinner />}
            {t("authfix.pwUpdate")}
          </Button>
        </form>
      </SectionCard>

      <SectionCard title={t("authfix.twoFaTitle")}>
        <div className="flex flex-col gap-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              {twoFaEnabled ? <ShieldCheck className="size-4 shrink-0 text-primary" aria-hidden /> : <Lock className="size-4 shrink-0 text-muted-foreground" aria-hidden />}
              <Badge variant={twoFaEnabled ? "default" : "secondary"}>{twoFaEnabled ? t("authfix.twoFaOn") : t("authfix.twoFaOff")}</Badge>
            </div>
            {twoFaEnabled ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setCode("");
                  setTwoFaError(null);
                  setDisableOpen(true);
                }}
              >
                {t("authfix.twoFaDisable")}
              </Button>
            ) : (
              <Button size="sm" disabled={twoFaBusy} onClick={startSetup}>
                {twoFaBusy && <Spinner className="size-3.5" />}
                {t("authfix.twoFaEnable")}
              </Button>
            )}
          </div>
          <p className="text-sm text-muted-foreground">{t("authfix.twoFaDesc")}</p>
        </div>
      </SectionCard>

      {/* Signed-in devices (ISSUE-046): list + revoke sessions. The current
          device's row carries no revoke affordance — revoking it here would
          sign the user out mid-session; logout lives in the shell menu. */}
      <SectionCard title={t("authfix.sessTitle")} subtitle={t("authfix.sessDesc")} className="lg:col-span-2">
        {sessionsQ.isLoading ? (
          <div className="flex flex-col gap-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <Skeleton key={i} className="h-10 w-full" />
            ))}
          </div>
        ) : sessionsQ.isError ? (
          // DS-03 rule: query-level failure renders the shared ErrRetry.
          <ErrRetry onRetry={() => sessionsQ.refetch()} errorMessage={errorMessage(sessionsQ.error)} />
        ) : sessions.length ? (
          <div className={cn("flex flex-col gap-3", sessions.length > 6 && "scroll-slim max-h-96 overflow-y-auto pe-1")}>
            {sessions.map((s) => (
              <div key={s.id} className="flex items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-2.5">
                  <MonitorSmartphone className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-sm font-medium">{s.device || t("authfix.sessUnknownDevice")}</span>
                      {s.current ? <Badge variant="soft">{t("authfix.sessCurrent")}</Badge> : null}
                    </div>
                    <p className="mt-0.5 text-xs tabular-nums text-muted-foreground">
                      {t("authfix.sessAdded", { date: fmtDateTime(s.createdAt, lang) })}
                      {" · "}
                      {t("authfix.sessExpires", { date: fmtDateTime(s.expiresAt, lang) })}
                    </p>
                  </div>
                </div>
                {s.current ? null : (
                  <AlertDialog>
                    <AlertDialogTrigger asChild>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-11 shrink-0 text-muted-foreground hover:text-destructive sm:size-9"
                        aria-label={t("authfix.sessRevoke")}
                        disabled={revokeM.isPending && revokeM.variables === s.id}
                      >
                        <Trash2 className="size-4" aria-hidden />
                      </Button>
                    </AlertDialogTrigger>
                    <AlertDialogContent>
                      <AlertDialogHeader>
                        <AlertDialogTitle>{t("authfix.sessRevokeConfirmTitle")}</AlertDialogTitle>
                        <AlertDialogDescription>{t("authfix.sessRevokeConfirmBody")}</AlertDialogDescription>
                      </AlertDialogHeader>
                      <AlertDialogFooter>
                        <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
                        <AlertDialogAction
                          className={destructiveDialogAction}
                          disabled={revokeM.isPending}
                          onClick={() => revokeM.mutate(s.id)}
                        >
                          {revokeM.isPending ? <Spinner /> : null}
                          {t("authfix.sessRevoke")}
                        </AlertDialogAction>
                      </AlertDialogFooter>
                    </AlertDialogContent>
                  </AlertDialog>
                )}
              </div>
            ))}
          </div>
        ) : null}
      </SectionCard>

      {/* 2FA enable dialog */}
      <Dialog open={setupOpen} onOpenChange={(o) => { if (!o) { setSetupOpen(false); setSetup(null); setCode(""); setTwoFaPw(""); setTwoFaError(null); } }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t("authfix.twoFaSetupTitle")}</DialogTitle>
            <DialogDescription>{t("authfix.twoFaSetupDesc")}</DialogDescription>
          </DialogHeader>
          {setup && (
            <FieldGroup className="gap-3">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="twofa-secret">{t("authfix.twoFaSecret")}</Label>
                <div className="flex items-center gap-2" dir="ltr">
                  <code id="twofa-secret" className="flex-1 select-all rounded-md bg-muted px-3 py-2 font-mono text-xs break-all">
                    {setup.secret}
                  </code>
                  <Button type="button" variant="outline" size="icon" className="size-11 shrink-0 sm:size-9" aria-label={t("common.copy")} onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(setup.secret);
                      toast.success(t("common.success"), { description: t("common.copied") });
                    } catch {
                      toast.error(t("common.error"), { description: t("agents.clipboardFail") });
                    }
                  }}>
                    <Copy className="size-4" aria-hidden />
                  </Button>
                </div>
              </div>
              <Field>
                <FieldLabel htmlFor="twofa-code">{t("authfix.twoFaCode")}</FieldLabel>
                <Input
                  id="twofa-code"
                  dir="ltr"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  className="tracking-widest"
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                  placeholder="123456"
                />
              </Field>
              {/* FN-3: password re-auth — same proof as password change. */}
              <Field>
                <FieldLabel htmlFor="twofa-pw">{t("authfix.pwCurrent")}</FieldLabel>
                <Input
                  id="twofa-pw"
                  type="password"
                  dir="ltr"
                  autoComplete="current-password"
                  required
                  value={twoFaPw}
                  onChange={(e) => setTwoFaPw(e.target.value)}
                  className="text-start"
                />
              </Field>
              {twoFaError && (
                <Alert variant="destructive">
                  <AlertTriangle aria-hidden />
                  <AlertDescription>{twoFaError}</AlertDescription>
                </Alert>
              )}
            </FieldGroup>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => { setSetupOpen(false); setSetup(null); setCode(""); setTwoFaPw(""); setTwoFaError(null); }}>
              {t("common.cancel")}
            </Button>
            <Button onClick={confirmEnable} disabled={twoFaBusy || code.trim().length !== 6 || !twoFaPw}>
              {twoFaBusy && <Spinner />}
              {t("authfix.twoFaConfirm")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 2FA disable dialog */}
      <Dialog open={disableOpen} onOpenChange={(o) => { if (!o) { setDisableOpen(false); setCode(""); setTwoFaError(null); } }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t("authfix.twoFaDisableTitle")}</DialogTitle>
            <DialogDescription>{t("authfix.twoFaDisableDesc")}</DialogDescription>
          </DialogHeader>
          <FieldGroup className="gap-3">
            <Field>
              <FieldLabel htmlFor="twofa-disable-code">{t("authfix.twoFaCode")}</FieldLabel>
              <Input
                id="twofa-disable-code"
                dir="ltr"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                className="tracking-widest"
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                placeholder="123456"
              />
            </Field>
            {twoFaError && (
              <Alert variant="destructive">
                <AlertTriangle aria-hidden />
                <AlertDescription>{twoFaError}</AlertDescription>
              </Alert>
            )}
          </FieldGroup>
          <DialogFooter>
            <Button variant="outline" onClick={() => { setDisableOpen(false); setCode(""); }}>
              {t("common.cancel")}
            </Button>
            <Button variant="destructive" className={destructiveDialogAction} onClick={confirmDisable} disabled={twoFaBusy || code.trim().length !== 6}>
              {twoFaBusy && <Spinner />}
              {t("authfix.twoFaDisableConfirm")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
