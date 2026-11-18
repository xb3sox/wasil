"use client";
// Sidebar org switcher — memberships dropdown (multi-org), single-org
// fallback and the memberships error-retry row. Switching logic lives in
// AppShell (onSwitch).

import { Badge } from "@/components/ui/badge";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Avatar } from "@/components/shared/ui-bits";
import { useI18n } from "@/lib/i18n";
import type { MembershipDTO, OrgDTO } from "@/lib/types";
import { ROLE_KEY } from "./nav-config";
import { AlertTriangle, Check, ChevronDown } from "lucide-react";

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
  const { t } = useI18n();
  return (
          <div className="min-w-0 flex-1">
          {memberships.length > 1 ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  className="group flex min-h-11 w-full min-w-0 items-center justify-between gap-1 rounded-lg px-1 py-0.5 text-start transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
                  aria-label={t("a11y.switchOrg")}
                  aria-busy={switchingOrg}
                >
                  <span className="min-w-0">
                    {/* Hierarchy: the active ORG is the operative tenant — it
                        leads in bold; the brand lives in the BrandMark beside
                        this block (app-shell header). */}
                    <span className="flex items-center gap-1.5">
                      <span className="truncate text-sm font-bold" dir="auto">{activeOrg?.name ?? t("brand")}</span>
                      {/* Demo-workspace honesty (final-audit fix): seeded demo
                          data must stay distinguishable from real business data
                          on every view — a quiet persistent chip in the shell. */}
                      {activeOrg?.isDemo && (
                        <Badge variant="secondary" className="shrink-0 px-1.5 py-0 text-3xs">{t("toast.demoChip")}</Badge>
                      )}
                    </span>
                    <span className="block truncate text-2xs text-muted-foreground">{t("brand")}</span>
                  </span>
                  {/* Flips on open; direction-neutral chevron reads correctly in RTL too. */}
                  <ChevronDown className="size-3.5 shrink-0 text-muted-foreground transition-transform group-data-[state=open]:rotate-180" aria-hidden />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-56">
                <DropdownMenuLabel>{switchingOrg ? t("org.switching") : t("a11y.switchOrg")}</DropdownMenuLabel>
                <DropdownMenuSeparator />
                {memberships.map((m) => (
                  <DropdownMenuItem key={m.org.id} disabled={switchingOrg} onSelect={() => onSwitch(m)}>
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
                    {m.org.id === activeOrg?.id ? <Check className="size-4 shrink-0 text-primary" aria-hidden /> : null}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          ) : (
            <>
              <div className="flex items-center gap-1.5">
                <span className="truncate text-sm font-bold" dir="auto">{activeOrg?.name ?? t("brand")}</span>
                {activeOrg?.isDemo && (
                  <Badge variant="secondary" className="shrink-0 px-1.5 py-0 text-3xs">{t("toast.demoChip")}</Badge>
                )}
              </div>
              <div className="truncate text-2xs text-muted-foreground">{t("brand")}</div>
            </>
          )}
          {isError && (
            <button
              type="button"
              onClick={onRetry}
              className="mt-0.5 flex items-center gap-1 rounded-sm text-2xs font-medium text-destructive underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
            >
              <AlertTriangle className="size-3 shrink-0" aria-hidden />
              {t("common.retry")}
            </button>
          )}
        </div>
  );
}
