"use client";
// Settings — workspace profile, team management, data & privacy, integrations, audit log.
import { useI18n } from "@/lib/i18n";
import { can, useApp } from "@/lib/store";
import { PageHeader } from "@/components/shared/ui-bits";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { WorkspaceTab } from "@/components/app/settings/workspace-tab";
import { SecurityTab } from "@/components/app/settings/security-tab";
import { TeamTab } from "@/components/app/settings/team-tab";
import { DataTab } from "@/components/app/settings/data-tab";
import { IntegrationsTab } from "@/components/app/settings/integrations-tab";
import { AuditTab } from "@/components/app/settings/audit-tab";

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
