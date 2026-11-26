"use client";
// Sidebar org switcher — sidebar-07 team-switcher pattern (Task 1-a): a kit
// SidebarMenuButton size="lg" trigger (BrandMark tile + org name + plan line +
// ChevronsUpDown) that collapses to the brand mark alone on the icon rail.
// The dropdown carries the real multi-org rows (per-org monogram, role badge,
// demo chip, active tint + check) plus a create-workspace entry that opens an
// inline Dialog (Field grammar). Switching logic stays in AppShell (onSwitch);
// creation mirrors the /api/org route contract (new org becomes active
// server-side — the client only syncs state).

import * as React from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";
import { Avatar, Spinner } from "@/components/shared/ui-bits";
import { BrandMark } from "@/components/shared/brand-mark";
import { Feedback } from "@/components/app/auth/feedback";
import { api, errorMessage, setActiveOrgClientId } from "@/lib/api";
import { useApp } from "@/lib/store";
import { useI18n } from "@/lib/i18n";
import { planOf } from "@/lib/plans";
import { cn } from "@/lib/utils";
import type { MembershipDTO, OrgDTO } from "@/lib/types";
import { ROLE_KEY } from "./nav-config";
import { AlertTriangle, Check, ChevronsUpDown, CircleAlert, Plus } from "lucide-react";

export function OrgSwitcher({
  memberships,
  isError,
  onRetry,
  activeOrg,
  switchingOrg,
  onSwitch,
}: {
  memberships: MembershipDTO[];
  isError: boolean;
  onRetry: () => void;
  activeOrg: OrgDTO | null;
  switchingOrg: boolean;
  onSwitch: (m: MembershipDTO) => void;
}) {
  const { t, lang } = useI18n();
  const { isMobile, state } = useSidebar();
  const [createOpen, setCreateOpen] = React.useState(false);
  // Plan line (team-switcher grammar): the ACTIVE org's plan rides under the
  // org name; demo workspaces append the honesty chip beside it.
  const plan = activeOrg ? planOf(activeOrg.plan) : null;
  const planLine = plan ? (lang === "en" ? plan.nameEn : plan.nameAr) : t("brand");

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            {/* size="lg" + the kit's icon-collapse rule: on the rail the button
                shrinks to the BrandMark tile alone; in the mobile sheet (no
                collapsible anchor) the full row always shows. */}
            {/* Label ONLY on the icon rail, where the identity is clipped to
                zero width (ISSUE-101 pattern). Expanded/mobile: NO aria-label
                — the name comes from content, which satisfies WCAG 2.5.3
                Label-in-Name by construction. A persistent aria-label can't
                embed the visible text reliably: the identity spans
                concatenate in the DOM without separators ("…للعطورGrowth…")
                and axe word-tokenizes, so the label breaks token contiguity
                (ISSUE-107 P3-6, axe 4.14 label-content-name-mismatch). */}
            <SidebarMenuButton
              size="lg"
              aria-label={state === "collapsed" && !isMobile ? t("a11y.switchOrg") : undefined}
              aria-busy={switchingOrg}
              className="data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground"
            >
              {/* Real platform logo (ISSUE-048) — the brand tile doubles as the
                  trigger's leading square and the rail's compact mark. Inline
                  width/height styles keep it 32px despite the button's svg
                  auto-sizing. */}
              <BrandMark size={32} rounded="rounded-lg" />
              <div className="grid min-w-0 flex-1 text-start text-sm leading-tight">
                <span className="truncate font-semibold" dir="auto">
                  {activeOrg?.name ?? t("brand")}
                </span>
                <span className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
                  <span className="truncate">{planLine}</span>
                  {activeOrg?.isDemo && (
                    <Badge variant="soft" className="h-4 shrink-0 px-1 text-3xs">
                      {t("toast.demoChip")}
                    </Badge>
                  )}
                </span>
              </div>
              {/* Sides are physical in Radix popper — flip with the language so
                  the chevron grammar stays "switcher", and the dropdown pops
                  toward the content area. */}
              <ChevronsUpDown className="ms-auto shrink-0 text-muted-foreground" />
            </SidebarMenuButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="start"
            side={isMobile ? "bottom" : lang === "ar" ? "left" : "right"}
            sideOffset={4}
            collisionPadding={8}
            className="w-64"
          >
            <DropdownMenuLabel className="text-xs text-muted-foreground">
              {switchingOrg ? t("org.switching") : t("shellfix.orgsLabel")}
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            {memberships.map((m) => (
              <DropdownMenuItem
                key={m.org.id}
                disabled={switchingOrg}
                onSelect={() => onSwitch(m)}
                className={cn(
                  "gap-2 p-2",
                  // Active row (team-switcher refined state): resting accent
                  // tint + a quiet brand ring; hover/focus re-tints via the
                  // kit's focus styles.
                  m.org.id === activeOrg?.id && "bg-accent/50 ring-1 ring-primary/25",
                )}
              >
                {/* Per-org monogram — the shared Avatar derives stable
                    initials/colors, giving each row a scannable identity. */}
                <Avatar name={m.org.name} size={26} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium" dir="auto">{m.org.name}</span>
                  <span className="mt-0.5 flex flex-wrap items-center gap-1">
                    <Badge variant="secondary" className="px-1.5 py-0 text-3xs">
                      {t(ROLE_KEY[m.role])}
                    </Badge>
                    {m.org.isDemo && (
                      <Badge variant="secondary" className="px-1.5 py-0 text-3xs">{t("toast.demoChip")}</Badge>
                    )}
                  </span>
                </span>
                {m.org.id === activeOrg?.id ? <Check className="shrink-0 text-primary" aria-hidden /> : null}
              </DropdownMenuItem>
            ))}
            <DropdownMenuSeparator />
            {/* Create-workspace entry (team-switcher "Add team" slot) — the
                workspace cap and validation live in the API route. */}
            <DropdownMenuItem onSelect={() => setCreateOpen(true)} className="gap-2 p-2">
              <span
                aria-hidden
                className="flex size-6 shrink-0 items-center justify-center rounded-md border border-border text-muted-foreground"
              >
                <Plus />
              </span>
              <span className="font-medium text-muted-foreground">{t("auth.createOrg")}</span>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        {isError && (
          <button
            type="button"
            onClick={onRetry}
            className="mt-0.5 flex items-center gap-1 rounded-sm px-1 text-2xs font-medium text-destructive underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 group-data-[collapsible=icon]:hidden"
          >
            <AlertTriangle className="size-3 shrink-0" aria-hidden />
            {t("common.retry")}
          </button>
        )}
      </SidebarMenuItem>
      <CreateOrgDialog open={createOpen} onOpenChange={setCreateOpen} />
    </SidebarMenu>
  );
}

/**
 * Inline create-workspace dialog — mirrors the auth CreateOrgPanel form
 * (Field grammar, name + optional industry) without its standalone-screen
 * chrome (brand anchor, sign-out escape hatch). On success the route has
 * already made the new org active (cookie); the client syncs the store,
 * refetches every org-scoped query and lands on Overview — the same
 * sequence AppShell's switchOrg runs.
 */
function CreateOrgDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const setActiveOrg = useApp((s) => s.setActiveOrg);
  const [name, setName] = React.useState("");
  const [industry, setIndustry] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  // Fresh form on every open — a stale draft (or a stale error) must never
  // resurface on the next visit.
  React.useEffect(() => {
    if (open) {
      setName("");
      setIndustry("");
      setError(null);
    }
  }, [open]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      const { org } = await api.org.create({ name: name.trim(), industry: industry || undefined });
      // POST /api/org already set the active-org cookie server-side — mirror
      // it client-side, then refetch everything (every view is org-scoped).
      setActiveOrgClientId(org.id);
      setActiveOrg(org, "OWNER");
      useApp.getState().navigate("overview");
      await qc.invalidateQueries();
      onOpenChange(false);
      toast.success(t("toast.orgCreated"));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{t("auth.creatingOrg")}</DialogTitle>
          <DialogDescription>{t("shellfix.createOrgDesc")}</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="flex flex-col gap-4">
          <FieldGroup className="gap-4">
            <Field>
              <FieldLabel htmlFor="new-org-name">{t("auth.orgName")}</FieldLabel>
              <Input
                id="new-org-name"
                autoFocus
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={t("auth.orgNamePh")}
                maxLength={160}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="new-org-industry">{t("auth.industry")}</FieldLabel>
              <Select value={industry} onValueChange={setIndustry}>
                <SelectTrigger id="new-org-industry" className="w-full">
                  <SelectValue placeholder={t("auth.industryPh")} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ECOMMERCE">{t("auth.industryEcommerce")}</SelectItem>
                  <SelectItem value="REAL_ESTATE">{t("auth.industryRealEstate")}</SelectItem>
                  <SelectItem value="SERVICES">{t("auth.industryServices")}</SelectItem>
                  <SelectItem value="APPOINTMENTS">{t("auth.industryAppointments")}</SelectItem>
                  <SelectItem value="OTHER">{t("auth.industryOther")}</SelectItem>
                </SelectContent>
              </Select>
            </Field>
          </FieldGroup>
          {error && (
            <Feedback tone="error" icon={CircleAlert}>
              {error}
            </Feedback>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
              {t("common.cancel")}
            </Button>
            <Button type="submit" disabled={busy || !name.trim()}>
              {busy && <Spinner />}
              {t("auth.createOrg")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
