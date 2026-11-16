"use client";
/* ─────────────────────────── Team ─────────────────────────── */

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, KeyRound, Trash2, UserPlus, X } from "lucide-react";
import type { InviteDTO, Role, TeamMemberDTO } from "@/lib/types";
import { api, errorMessage } from "@/lib/api";
import { can, useApp } from "@/lib/store";
import { useI18n } from "@/lib/i18n";
import { fmtDate } from "@/lib/format";
import { Avatar, EmptyState, SectionCard, destructiveDialogAction, Spinner, ErrRetry } from "@/components/shared/ui-bits";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Item, ItemActions, ItemContent, ItemGroup, ItemMedia, ItemTitle } from "@/components/ui/item";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { toast } from "sonner";

const ROLE_LABEL: Record<Role, string> = {
  OWNER: "st.roleOwner",
  ADMIN: "st.roleAdmin",
  AGENT_MANAGER: "st.roleAgentManager",
  SUPPORT_AGENT: "st.roleSupportAgent",
  VIEWER: "st.roleViewer",
};

const ASSIGNABLE: Role[] = ["ADMIN", "AGENT_MANAGER", "SUPPORT_AGENT", "VIEWER"];

// Loose email check for the invite dialog — the SAME regex literal as
// leads/leads-shared (that file is out of this task's ownership, so the
// literal is repeated here with a comment instead of imported).
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function TeamTab() {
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
  const inviteEmailOk = EMAIL_RE.test(inviteEmail.trim());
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
                  <div className="flex flex-col gap-2 rounded-lg border p-2.5">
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
                    {/* kbd hint — the copy button is not the only path. */}
                    <p className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                      <kbd dir="ltr" className="rounded-md border bg-muted px-1.5 py-0.5 font-mono text-3xs">
                        Ctrl + C
                      </kbd>
                      {t("settingsfix.copyKbdHint")}
                    </p>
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
                  <FieldGroup className="gap-3">
                    <Field data-invalid={inviteEmailBad}>
                      <FieldLabel htmlFor="inv-email">{t("st.inviteEmail")}</FieldLabel>
                      <Input
                        id="inv-email"
                        dir="ltr"
                        type="email"
                        autoComplete="email"
                        value={inviteEmail}
                        onChange={(e) => setInviteEmail(e.target.value)}
                        placeholder="name@company.sa"
                        className="text-start"
                        aria-invalid={inviteEmailBad || undefined}
                        aria-describedby={inviteEmailBad ? "inv-email-error" : undefined}
                      />
                      {inviteEmailBad ? (
                        <FieldError id="inv-email-error">{t("settingsfix.emailInvalid")}</FieldError>
                      ) : null}
                    </Field>
                    <Field>
                      <FieldLabel htmlFor="inv-role">{t("st.inviteRole")}</FieldLabel>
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
                    </Field>
                  </FieldGroup>
                    <DialogFooter>
                      <Button type="button" variant="outline" onClick={() => closeInvite(false)}>{t("common.cancel")}</Button>
                      <Button type="submit" disabled={invite.isPending || !inviteEmailOk}>
                        {invite.isPending ? <Spinner aria-hidden /> : <UserPlus aria-hidden />}
                        {t("st.inviteSend")}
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
                            inbox tables so every in-row select is the same height.
                            aria-label combines column + member: a screen-reader user
                            tabbing the role column hears whose role it is. */}
                        <SelectTrigger
                          size="sm"
                          className="w-36"
                          aria-label={`${t("st.colRole")}: ${m.name}`}
                        >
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
          /* Pending-invite rows ride the kit Item slots (ISSUE-101 B1):
             ItemMedia = avatar, ItemContent = email/role/expiry, ItemActions
             = revoke. Same content and behaviors as the previous <li> grid. */
          <ItemGroup className="divide-y">
            {teamQ.data.invites.map((inv) => {
              return (
              <Item key={inv.id} size="sm" className="gap-3 rounded-none px-0 py-2.5">
                <ItemMedia>
                  <Avatar name={inv.email} size={32} />
                </ItemMedia>
                <ItemContent className="min-w-0 flex-1 gap-0.5">
                  <ItemTitle className="block w-full truncate font-normal" dir="ltr">{inv.email}</ItemTitle>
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
                </ItemContent>
                {isAdmin ? (
                  <ItemActions>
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
                  </ItemActions>
                ) : null}
              </Item>
              );
            })}
          </ItemGroup>
        )}
      </SectionCard>
    </div>
  );
}
