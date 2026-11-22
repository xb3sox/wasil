"use client";
// One-click demo personas (DEMO_MODE only) — divider + persona grid + the
// copy-to-clipboard password chip. Sign-in itself stays in the orchestrator
// (onDemoLogin); only the per-button spinner state lives here.

import * as React from "react";
import { FieldSeparator } from "@/components/ui/field";
import { IconChip, Spinner } from "@/components/shared/ui-bits";
import { useI18n } from "@/lib/i18n";
import type { View } from "@/lib/store";
import { Sparkles, Check, Copy, Crown, ShieldCheck, UserCog, Headset, ServerCog, Eye } from "lucide-react";

/**
 * One-click demo personas (DEMO_MODE only). Each maps to a seeded account so
 * reviewers can experience every permission tier — including the platform
 * operations console — without touching the keyboard.
 */
const DEMO_ACCOUNTS: { role: string; labelKey: string; email: string; landing: View }[] = [
  { role: "OWNER", labelKey: "st.roleOwner", email: "demo@wasil.ai", landing: "overview" },
  { role: "PLATFORM", labelKey: "auth.demoPlatform", email: "platform@wasil.ai", landing: "platform" },
  { role: "ADMIN", labelKey: "st.roleAdmin", email: "workspace-admin@wasil.ai", landing: "overview" }, // F-11: renamed from admin@wasil.ai
  { role: "AGENT_MANAGER", labelKey: "st.roleAgentManager", email: "manager@wasil.ai", landing: "overview" },
  { role: "SUPPORT_AGENT", labelKey: "st.roleSupportAgent", email: "noura@wasil.ai", landing: "inbox" },
  { role: "VIEWER", labelKey: "st.roleViewer", email: "viewer@wasil.ai", landing: "overview" },
];

/** Distinct glyph per persona — instant scannability across the grid. */
const DEMO_ROLE_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  OWNER: Crown,
  PLATFORM: ServerCog,
  ADMIN: ShieldCheck,
  AGENT_MANAGER: UserCog,
  SUPPORT_AGENT: Headset,
  VIEWER: Eye,
};

export function DemoPanel({
  busy,
  onDemoLogin,
}: {
  busy: boolean;
  onDemoLogin: (role: string, landing: View) => Promise<string | null>;
}) {
  const { t } = useI18n();
  // Persona currently signing in — powers the per-button spinner.
  const [demoRole, setDemoRole] = React.useState<string | null>(null);
  // Demo-password copy feedback (auto-resets).
  const [copiedPw, setCopiedPw] = React.useState(false);

  return (
    <>
      {/* Labeled divider via the shadcn Field kit (ISSUE-072) — replaces
          the hand-rolled absolute border-t + overlay label. */}
      <FieldSeparator className="my-5">{t("auth.quickLogin")}</FieldSeparator>
      {/* One click = one persona. Leading role glyph (unique per persona)
          + role name + email keep the grid scannable while manual
          credential entry stays possible (single demo password). */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3" role="group" aria-label={t("auth.quickLogin")}>
        {DEMO_ACCOUNTS.map((acct) => {
          const RoleIcon = DEMO_ROLE_ICONS[acct.role] ?? Sparkles;
          return (
            <button
              key={acct.role}
              type="button"
              disabled={busy}
              title={acct.email}
              onClick={() => {
                setDemoRole(acct.role);
                onDemoLogin(acct.role, acct.landing).finally(() => setDemoRole(null));
              }}
              className="group flex min-h-[52px] items-center gap-2.5 rounded-xl border bg-card px-2.5 py-2 text-start transition-all hover:border-primary/50 hover:bg-primary/5 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-50 active:scale-[0.99]"
            >
              <IconChip
                icon={demoRole === acct.role ? Spinner : RoleIcon}
                size="sm"
                className="transition-colors group-hover:bg-primary/15"
              />
              <span className="flex min-w-0 flex-1 flex-col gap-1">
                {/* Role label wraps (was truncate — "Workspace admin" collapsed
                    to "Worksp…" in the 3-col grid); only the mono email keeps
                    the single-line clamp since it is secondary info. */}
                <span className="text-xs font-semibold leading-tight">{t(acct.labelKey)}</span>
                <span className="truncate font-mono text-2xs leading-none text-muted-foreground" dir="ltr">{acct.email}</span>
              </span>
            </button>
          );
        })}
      </div>
      {/* Demo password as a copy-to-clipboard chip — the credential lives
          right where it's needed instead of a far-away footnote. */}
      <div className="mt-3 flex justify-center">
        <button
          type="button"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText("demo1234");
              setCopiedPw(true);
              window.setTimeout(() => setCopiedPw(false), 2000);
            } catch {
              /* clipboard denied (http) — chip still shows the password */
            }
          }}
          className="inline-flex min-h-10 items-center gap-1.5 rounded-full border bg-muted/50 px-3 py-1 text-xs text-muted-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
          aria-label={copiedPw ? t("auth.copied") : `${t("auth.demoPwLabel")} demo1234`}
        >
          <span>{t("auth.demoPwLabel")}</span>
          <code className="font-mono font-semibold text-foreground" dir="ltr">demo1234</code>
          {copiedPw ? <Check className="size-3 text-primary" aria-hidden /> : <Copy className="size-3" aria-hidden />}
        </button>
      </div>
    </>
  );
}
