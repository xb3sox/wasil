"use client";
// Settings — workspace profile, team management, data & privacy, integrations, audit log.
// Tabs are deep-linkable: the active tab syncs to location.hash (replaceState,
// never pushes history) and is read back from the hash on mount.
import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { useI18n } from "@/lib/i18n";
import { can, useApp } from "@/lib/store";
import { PageHeader } from "@/components/shared/ui-bits";
import { Spinner as SpinnerPrimitive } from "@/components/ui/spinner";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { WorkspaceTab } from "@/components/app/settings/workspace-tab";
import { SecurityTab } from "@/components/app/settings/security-tab";
import { TeamTab } from "@/components/app/settings/team-tab";
import { DataTab } from "@/components/app/settings/data-tab";
import { AuditTab } from "@/components/app/settings/audit-tab";

// Integrations tab pulls the keys/webhooks machinery — lazy chunk so it never
// loads for members who only visit the workspace/team tabs.
const IntegrationsTab = dynamic(
  () => import("@/components/app/settings/integrations-tab").then((m) => m.IntegrationsTab),
  {
    ssr: false,
    // Labeled centered spinner — component scope reaches useI18n without a
    // PageSpinner wrapper (mirrors the view-host fallbacks).
    loading: () => <TabSpinner />,
  },
);

function TabSpinner() {
  const { t } = useI18n();
  return (
    <div className="flex min-h-40 items-center justify-center" role="status" aria-busy="true">
      <SpinnerPrimitive label={t("common.loading")} className="size-8 text-muted-foreground" />
    </div>
  );
}

const TAB_IDS = ["workspace", "security", "team", "data", "integrations", "audit"] as const;
type TabId = (typeof TAB_IDS)[number];

export function SettingsView() {
  const { t } = useI18n();
  const activeOrg = useApp((s) => s.activeOrg);
  const activeRole = useApp((s) => s.activeRole);
  // API keys & webhooks are ADMIN+ only on the backend (requireAuth) — the
  // whole tab is hidden below that so VIEWER/SUPPORT_AGENT never see a 403 UI.
  const isAdmin = can(activeRole, "ADMIN");

  const [tab, setTab] = useState<TabId>("workspace");

  // Deep link: read #tab on mount (guarded against unknown/hidden tabs) and
  // normalize the hash. replaceState — no history spam.
  useEffect(() => {
    const h = typeof window === "undefined" ? "" : window.location.hash.replace("#", "");
    if (!(TAB_IDS as readonly string[]).includes(h)) return;
    if (h === "integrations" && !isAdmin) return;
    setTab(h as TabId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const changeTab = (v: string) => {
    setTab(v as TabId);
    if (typeof window !== "undefined") {
      window.history.replaceState(null, "", `#${v}`);
    }
  };

  return (
    <div className="flex flex-col gap-6" data-view="settings">
      <PageHeader title={t("st.title")} subtitle={t("st.subtitle")} />
      <Tabs value={tab} onValueChange={changeTab}>
        {/* Mobile: horizontal scroll instead of wrap — labels stay on one line
            and the list never jumps to two rows mid-word. */}
        <TabsList className="scroll-slim h-auto w-full justify-start overflow-x-auto flex-nowrap sm:w-auto">
          <TabsTrigger value="workspace" className="shrink-0">{t("st.tabWorkspace")}</TabsTrigger>
          <TabsTrigger value="security" className="shrink-0">{t("authfix.tabSecurity")}</TabsTrigger>
          <TabsTrigger value="team" className="shrink-0">{t("st.tabTeam")}</TabsTrigger>
          <TabsTrigger value="data" className="shrink-0">{t("st.tabData")}</TabsTrigger>
          {isAdmin ? <TabsTrigger value="integrations" className="shrink-0">{t("settingsfix.integrations")}</TabsTrigger> : null}
          <TabsTrigger value="audit" className="shrink-0">{t("st.tabAudit")}</TabsTrigger>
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
