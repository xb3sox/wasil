"use client";
// Settings — workspace profile, team management, data & privacy, audit log.
import * as React from "react";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle, Building2, Copy, DatabaseBackup, Download, RefreshCw, ShieldCheck,
  Trash2, UserPlus, X,
} from "lucide-react";
import type { InviteDTO, Role, TeamMemberDTO } from "@/lib/types";
import { api, errorMessage } from "@/lib/api";
import { can, useApp } from "@/lib/store";
import { useI18n } from "@/lib/i18n";
import { planOf } from "@/lib/plans";
import { fmtDateTime } from "@/lib/format";
import { Avatar, PageHeader, SectionCard } from "@/components/shared/ui-bits";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { Separator } from "@/components/ui/separator";
import { useToast } from "@/hooks/use-toast";

const INDUSTRIES = ["RETAIL", "RESTAURANTS", "REAL_ESTATE", "HEALTH", "EDUCATION", "SERVICES", "TECH", "OTHER"] as const;
const INDUSTRY_LABEL: Record<string, string> = {
  RETAIL: "st.indRetail",
  RESTAURANTS: "st.indRestaurants",
  REAL_ESTATE: "st.indRealEstate",
  HEALTH: "st.indHealth",
  EDUCATION: "st.indEducation",
  SERVICES: "st.indServices",
  TECH: "st.indTech",
  OTHER: "st.indOther",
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
  const { activeOrg } = useApp();
  return (
    <div className="space-y-6" data-view="settings">
      <PageHeader title={t("st.title")} subtitle={t("st.subtitle")} />
      <Tabs defaultValue="workspace">
        <TabsList className="h-auto w-full flex-wrap justify-start sm:w-auto sm:flex-nowrap">
          <TabsTrigger value="workspace">{t("st.tabWorkspace")}</TabsTrigger>
          <TabsTrigger value="team">{t("st.tabTeam")}</TabsTrigger>
          <TabsTrigger value="data">{t("st.tabData")}</TabsTrigger>
          <TabsTrigger value="audit">{t("st.tabAudit")}</TabsTrigger>
        </TabsList>
        <TabsContent value="workspace" className="mt-4">
          {/* key: remount per org — local form state can never carry a stale
              org's profile into a Save after switching workspaces. */}
          <WorkspaceTab key={activeOrg?.id ?? "none"} />
        </TabsContent>
        <TabsContent value="team" className="mt-4">
          <TeamTab />
        </TabsContent>
        <TabsContent value="data" className="mt-4">
          <DataTab />
        </TabsContent>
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
  const { activeOrg, activeRole, setActiveOrg, setSettingsDirty } = useApp();
  const qc = useQueryClient();
  const { toast } = useToast();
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
      toast({ description: t("st.savedToast") });
      qc.invalidateQueries({ queryKey: ["me"] });
    },
    onError: (err) => toast({ description: errorMessage(err), variant: "destructive" }),
  });

  if (!activeOrg) return null;
  const plan = planOf(activeOrg.plan);
  const knownIndustry = industry && (INDUSTRIES as readonly string[]).includes(industry);

  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <SectionCard title={t("st.wsTitle")} className="lg:col-span-2">
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!isAdmin || !name.trim()) return;
            update.mutate({ name: name.trim(), industry, website, description });
          }}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="ws-name">{t("st.wsName")}</Label>
              <Input id="ws-name" value={name} onChange={(e) => setName(e.target.value)} disabled={!isAdmin} required />
            </div>
            <div className="space-y-1.5">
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
            <div className="space-y-1.5">
              <Label htmlFor="ws-website">{t("st.wsWebsite")}</Label>
              <Input id="ws-website" dir="ltr" value={website} onChange={(e) => setWebsite(e.target.value)} disabled={!isAdmin} placeholder="https://" className="text-start" />
            </div>
            <div className="space-y-1.5">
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
          <div className="space-y-1.5">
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
        <dl className="space-y-4 text-sm">
          <div>
            <dt className="text-xs text-muted-foreground">{t("st.identity")}</dt>
            <dd dir="ltr" className="mt-0.5 text-start font-medium tabular-nums">{activeOrg.slug}</dd>
          </div>
          <Separator />
          <div>
            <dt className="text-xs text-muted-foreground">{t("st.planLabel")}</dt>
            <dd className="mt-1">
              <Badge variant="secondary">{lang === "ar" ? plan.nameAr : plan.nameEn}</Badge>
            </dd>
          </div>
          <Separator />
          <div>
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
  const { t } = useI18n();
  const { user, activeRole } = useApp();
  const qc = useQueryClient();
  const { toast } = useToast();
  const isAdmin = can(activeRole, "ADMIN");

  const teamQ = useQuery({ queryKey: ["team"], queryFn: () => api.team.list() });

  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<Role>("SUPPORT_AGENT");
  const [invited, setInvited] = useState<InviteDTO | null>(null);
  // The email input is not inside a <form>, so native type=email validation
  // never runs — gate the send button on a real shape instead of just
  // non-emptiness (the server rejects malformed emails, but the round-trip
  // and error toast are avoidable friction).
  const inviteEmailOk = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(inviteEmail.trim());

  const invalidate = () => qc.invalidateQueries({ queryKey: ["team"] });

  const invite = useMutation({
    mutationFn: () => api.team.invite(inviteEmail.trim(), inviteRole),
    onSuccess: (res) => {
      setInvited(res.invite);
      toast({ description: t("st.inviteToast") });
      invalidate();
    },
    onError: (err) => toast({ description: errorMessage(err), variant: "destructive" }),
  });

  const setRole = useMutation({
    mutationFn: ({ membershipId, role }: { membershipId: string; role: string }) => api.team.setRole(membershipId, role),
    onSuccess: () => {
      toast({ description: t("st.roleChangedToast") });
      invalidate();
    },
    onError: (err) => toast({ description: errorMessage(err), variant: "destructive" }),
  });

  const remove = useMutation({
    mutationFn: (membershipId: string) => api.team.remove(membershipId),
    onSuccess: () => {
      toast({ description: t("st.removedToast") });
      invalidate();
    },
    onError: (err) => toast({ description: errorMessage(err), variant: "destructive" }),
  });

  const revoke = useMutation({
    mutationFn: (inviteId: string) => api.team.revokeInvite(inviteId),
    onSuccess: () => {
      toast({ description: t("st.revokeToast") });
      invalidate();
    },
    onError: (err) => toast({ description: errorMessage(err), variant: "destructive" }),
  });

  const inviteLink = invited && typeof window !== "undefined" ? `${window.location.origin}/?invite=${invited.token}` : "";

  const closeInvite = (open: boolean) => {
    setInviteOpen(open);
    if (!open) {
      setInvited(null);
      setInviteEmail("");
      setInviteRole("SUPPORT_AGENT");
    }
  };

  return (
    <div className="space-y-4">
      <SectionCard
        title={t("st.tabTeam")}
        contentClassName="p-0"
        actions={
          <Dialog open={inviteOpen} onOpenChange={closeInvite}>
            <DialogTrigger asChild>
              <Button size="sm" disabled={!isAdmin}>
                <UserPlus className="size-4" />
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
                      aria-label={t("common.copy")}
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(inviteLink);
                          toast({ description: t("common.copied") });
                        } catch {
                          toast({ description: t("common.error"), variant: "destructive" });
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
                  </DialogHeader>
                  <div className="space-y-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="inv-email">{t("st.inviteEmail")}</Label>
                      <Input
                        id="inv-email"
                        dir="ltr"
                        type="email"
                        value={inviteEmail}
                        onChange={(e) => setInviteEmail(e.target.value)}
                        placeholder="name@company.sa"
                        className="text-start"
                      />
                    </div>
                    <div className="space-y-1.5">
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
                  </div>
                  <DialogFooter>
                    <Button variant="outline" onClick={() => closeInvite(false)}>{t("common.cancel")}</Button>
                    <Button disabled={invite.isPending || !inviteEmailOk} onClick={() => invite.mutate()}>
                      {invite.isPending ? t("common.loading") : t("st.inviteSend")}
                    </Button>
                  </DialogFooter>
                </>
              )}
            </DialogContent>
          </Dialog>
        }
      >
        {teamQ.isLoading ? (
          <div className="space-y-3 p-4">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="flex items-center gap-3">
                <Skeleton className="size-9 rounded-full" />
                <Skeleton className="h-4 flex-1" />
                <Skeleton className="h-6 w-24" />
              </div>
            ))}
          </div>
        ) : teamQ.isError ? (
          <div className="flex items-center justify-center gap-2 py-10 text-sm text-destructive">
            <AlertTriangle className="size-4" />
            <span>{errorMessage(teamQ.error)}</span>
            <Button variant="outline" size="sm" onClick={() => teamQ.refetch()}>
              <RefreshCw className="size-3.5" />
              {t("common.retry")}
            </Button>
          </div>
        ) : (
          <div className="overflow-x-auto">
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
                          <div className="truncate text-sm font-medium">{m.name}</div>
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
                        // server-side by team/role).
                        disabled={!isAdmin || m.role === "OWNER" || m.userId === user?.id}
                      >
                        <SelectTrigger className="w-36">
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
                      {isAdmin && m.role !== "OWNER" && m.userId !== user?.id ? (
                        <AlertDialog>
                          <AlertDialogTrigger asChild>
                            <Button variant="ghost" size="icon" className="size-9 text-muted-foreground hover:text-destructive" aria-label={t("st.removeMember")}>
                              <Trash2 className="size-4" />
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
                                className="bg-destructive text-white hover:bg-destructive/90 dark:bg-destructive/60"
                                disabled={remove.isPending}
                                onClick={() => remove.mutate(m.id)}
                              >
                                {remove.isPending ? <span className="block size-4 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden /> : null}
                                {t("common.confirm")}
                              </AlertDialogAction>
                            </AlertDialogFooter>
                          </AlertDialogContent>
                        </AlertDialog>
                      ) : null}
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
          <p className="py-4 text-center text-sm text-muted-foreground">{t("st.noInvites")}</p>
        ) : (
          <ul className="divide-y">
            {teamQ.data.invites.map((inv) => (
              <li key={inv.id} className="flex items-center justify-between gap-3 py-2.5">
                <div className="flex min-w-0 items-center gap-3">
                  <Avatar name={inv.email} className="size-8" />
                  <div className="min-w-0">
                    <div dir="ltr" className="truncate text-sm text-start">{inv.email}</div>
                    <div className="text-xs text-muted-foreground">{t(ROLE_LABEL[inv.role])}</div>
                  </div>
                </div>
                {isAdmin ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-muted-foreground hover:text-destructive"
                    disabled={revoke.isPending}
                    onClick={() => revoke.mutate(inv.id)}
                  >
                    <X className="size-3.5" />
                    {t("st.revoke")}
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </SectionCard>
    </div>
  );
}

/* ─────────────────────────── Data & privacy ─────────────────────────── */

function DataTab() {
  const { t } = useI18n();
  const { activeOrg, activeRole, setActiveOrg } = useApp();
  const qc = useQueryClient();
  const { toast } = useToast();
  const isAdmin = can(activeRole, "ADMIN");
  // Server enforces OWNER for org deletion — gating the UI on ADMIN would let
  // non-owners reach an enabled danger zone that always 403s.
  const isOwner = activeRole === "OWNER";
  const [confirmName, setConfirmName] = useState("");
  const [dangerOpen, setDangerOpen] = useState(false);

  const update = useMutation({
    mutationFn: (data: Parameters<typeof api.org.update>[0]) => api.org.update(data),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ["me"] });
      toast({ description: t("st.savedToast") });
      if (res.org) setActiveOrg(res.org, activeRole);
    },
    onError: (err) => toast({ description: errorMessage(err), variant: "destructive" }),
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
      toast({ description: t("st.exportToast") });
    },
    onError: (err) => toast({ description: errorMessage(err), variant: "destructive" }),
  });

  const deleteAll = useMutation({
    // The typed confirmation must be transmitted — the server rejects an empty
    // body with 400 before any role check.
    mutationFn: (name: string) => api.data.deleteAll(name),
    onSuccess: () => {
      toast({ description: t("st.dangerToast") });
      setConfirmName("");
      setDangerOpen(false);
      qc.invalidateQueries();
    },
    onError: (err) => toast({ description: errorMessage(err), variant: "destructive" }),
  });

  if (!activeOrg) return null;

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {/* Retention */}
      <SectionCard title={t("st.retention")}>
        <div className="max-w-xs space-y-1.5">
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
        <Button disabled={exportAll.isPending} onClick={() => exportAll.mutate()}>
          <Download className="size-4" />
          {exportAll.isPending ? t("common.loading") : t("st.exportBtn")}
        </Button>
        <p className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground">
          <DatabaseBackup className="size-3.5" />
          wasil-export.json
        </p>
      </SectionCard>

      {/* Danger zone */}
      <section className="rounded-xl border border-destructive/40 bg-card lg:col-span-2">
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
              if (!o) setConfirmName("");
            }}
          >
            <AlertDialogTrigger asChild>
              <Button variant="destructive" disabled={!isOwner}>
                <Trash2 className="size-4" />
                {t("st.dangerConfirm")}
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>{t("st.dangerTitle")}</AlertDialogTitle>
                <AlertDialogDescription>{t("st.dangerDesc")}</AlertDialogDescription>
              </AlertDialogHeader>
              <div className="space-y-1.5">
                <Label htmlFor="danger-confirm">{t("st.dangerType")}</Label>
                <Input
                  id="danger-confirm"
                  value={confirmName}
                  onChange={(e) => setConfirmName(e.target.value)}
                  placeholder={activeOrg.name}
                  autoComplete="off"
                />
                {!isOwner && <p className="text-xs text-destructive">{t("st.dangerOwnerOnly")}</p>}
              </div>
              <AlertDialogFooter>
                <AlertDialogCancel onClick={() => setConfirmName("")}>{t("common.cancel")}</AlertDialogCancel>
                <AlertDialogAction
                  className="bg-destructive text-white hover:bg-destructive/90 dark:bg-destructive/60"
                  disabled={!isOwner || confirmName !== activeOrg.name || deleteAll.isPending}
                  onClick={(e) => {
                    e.preventDefault();
                    deleteAll.mutate(confirmName);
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
  const auditQ = useQuery({ queryKey: ["audit"], queryFn: () => api.audit.list(100) });

  return (
    <SectionCard title={t("st.tabAudit")} contentClassName="p-0">
      {auditQ.isLoading ? (
        <div className="space-y-3 p-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-8 w-full" />
          ))}
        </div>
      ) : auditQ.isError ? (
        <div className="flex items-center justify-center gap-2 py-10 text-sm text-destructive">
          <AlertTriangle className="size-4" />
          <span>{errorMessage(auditQ.error)}</span>
          <Button variant="outline" size="sm" onClick={() => auditQ.refetch()}>
            <RefreshCw className="size-3.5" />
            {t("common.retry")}
          </Button>
        </div>
      ) : !auditQ.data?.length ? (
        <p className="py-10 text-center text-sm text-muted-foreground">{t("st.emptyAudit")}</p>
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
                  <TableCell className="max-w-40 truncate text-sm text-muted-foreground">{a.actorRef || t("st.actorSystem")}</TableCell>
                  <TableCell dir="ltr" className="max-w-44 truncate text-start text-xs text-muted-foreground">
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
