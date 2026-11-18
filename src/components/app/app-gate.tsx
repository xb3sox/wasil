"use client";
// AppGate — the signed-in application gate, isolated in its own module so the
// "/" entry bundle can code-split it (ISSUE-109 A3-12): statically importing
// AppGate from app-root.tsx pulled the entire dashboard tree (AppShell,
// recharts, markdown, table views — ~500KB+ gzip) into the landing page's
// first load for every signed-out visitor and crawler. app-root.tsx loads
// this module via next/dynamic; the loading fallback is the same
// FullScreenLoader the gate itself shows while the ["me"] query resolves, so
// the signed-in first paint is unchanged.
//
// The signed-out render is delegated to the `fallback` prop (the landing)
// supplied by app-root.tsx — keeps this module free of a static landing
// import while preserving the stale-cookie degradation path.

import * as React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useI18n } from "@/lib/i18n";
import { api, setUnauthorizedHandler, setActiveOrgClientId } from "@/lib/api";
import { useApp } from "@/lib/store";
import { AppShell } from "@/components/app/app-shell";
import { CreateOrgPanel } from "@/components/app/auth-panel";
import { Button } from "@/components/ui/button";
import { FullScreenLoader } from "@/components/app/full-screen-loader";
import { AlertTriangle, RefreshCw } from "lucide-react";

export function AppGate({ fallback }: { fallback?: React.ReactNode }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["me"],
    queryFn: () => api.auth.me(),
    staleTime: 60_000,
  });
  // Selector form: subscribing to the whole store re-rendered the gate (and
  // everything under it) on ANY state change — sidebar toggles, nav, etc.
  const user = useApp((s) => s.user);
  const activeOrg = useApp((s) => s.activeOrg);
  const setUser = useApp((s) => s.setUser);
  const setActiveOrg = useApp((s) => s.setActiveOrg);

  // A mid-session 401 drops the token inside api.request — reset the cached
  // session here so the UI actually returns to the signed-out state.
  React.useEffect(() => {
    setUnauthorizedHandler(() => {
      qc.setQueryData(["me"], { user: null, memberships: [], activeOrgId: null });
      useApp.getState().setUser(null);
      useApp.getState().setActiveOrg(null, null);
    });
    return () => setUnauthorizedHandler(null);
  }, [qc]);

  React.useEffect(() => {
    if (!data) return;
    setUser(data.user);
    const m = data.memberships?.find((x) => x.org.id === data.activeOrgId) ?? data.memberships?.[0];
    setActiveOrgClientId(data.activeOrgId ?? null);
    setActiveOrg(m?.org ?? null, m?.role ?? null);
    // A signed-out state must not keep the previous session's ?view=… in the
    // URL — the next login would otherwise boot-restore into that view
    // instead of Overview (stale cross-session deep link). Deep-link tokens
    // (?reset / ?invite / ?verified) are PRESERVED — the auth panel consumes
    // them on mount and cleans them up itself.
    if (!data.user && typeof window !== "undefined" && window.location.search) {
      try {
        const sp = new URLSearchParams(window.location.search);
        if (sp.get("reset") || sp.get("invite") || sp.get("verified")) return;
        window.history.replaceState(null, "", window.location.pathname);
      } catch {
        /* non-blocking cosmetic */
      }
    }
  }, [data, setUser, setActiveOrg]);

  if (isLoading) return <FullScreenLoader />;
  if (isError)
    return (
      <div className="flex min-h-dvh items-center justify-center bg-background px-4">
        <div className="w-full max-w-sm rounded-xl border bg-card p-6 text-center">
          <span className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-destructive/10 text-destructive">
            <AlertTriangle className="size-6" aria-hidden />
          </span>
          <h2 className="mt-4 text-lg font-bold">{t("me.errorTitle")}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{t("me.errorDesc")}</p>
          <Button className="mt-4" onClick={() => void refetch()}>
            <RefreshCw className="size-4" aria-hidden />
            {t("common.retry")}
          </Button>
        </div>
      </div>
    );
  // Signed-out (stale/invalid session cookie at SSR, or a mid-session 401):
  // the caller decides what a signed-out visitor sees — the landing on "/",
  // and null for embedded uses.
  if (!user) return fallback ?? null;
  if (!activeOrg)
    return (
      <div className="flex min-h-dvh items-center justify-center bg-background px-4">
        <CreateOrgPanel />
      </div>
    );
  return <AppShell />;
}
