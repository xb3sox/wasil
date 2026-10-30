"use client";
import * as React from "react";
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { ThemeProvider } from "next-themes";
import { I18nProvider } from "@/lib/i18n";
import { api, setActiveOrgClientId } from "@/lib/api";
import { useApp } from "@/lib/store";
import { AppShell } from "@/components/app/app-shell";
import { AuthPanel, CreateOrgPanel } from "@/components/app/auth-panel";
import { Landing } from "@/components/marketing/landing";
import { Loader2, Sparkles } from "lucide-react";

function FullScreenLoader({ label }: { label?: string }) {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-3 bg-background">
      <span className="flex size-12 animate-pulse items-center justify-center rounded-2xl bg-primary text-primary-foreground">
        <Sparkles className="size-6" />
      </span>
      {label ? <p className="text-sm text-muted-foreground">{label}</p> : <Loader2 className="size-4 animate-spin text-muted-foreground" />}
    </div>
  );
}

function AppGate() {
  const { data, isLoading } = useQuery({
    queryKey: ["me"],
    queryFn: () => api.auth.me(),
    staleTime: 60_000,
  });
  const { user, activeOrg, setUser, setActiveOrg } = useApp();

  React.useEffect(() => {
    if (!data) return;
    setUser(data.user);
    const m = data.memberships?.find((x) => x.org.id === data.activeOrgId) ?? data.memberships?.[0];
    setActiveOrgClientId(data.activeOrgId ?? null);
    setActiveOrg(m?.org ?? null, m?.role ?? null);
  }, [data, setUser, setActiveOrg]);

  if (isLoading) return <FullScreenLoader />;
  if (!user) return <LandingWithDemo />;
  if (!activeOrg)
    return (
      <div className="flex min-h-dvh items-center justify-center bg-background px-4">
        <CreateOrgPanel />
      </div>
    );
  return <AppShell />;
}

function PublicDemoWidget() {
  // Loads the real embeddable widget against the public demo agent so visitors
  // on the landing page chat with an actual AI employee.
  React.useEffect(() => {
    let disposed = false;
    const el = document.createElement("script");
    el.src = "/widget.js";
    el.async = true;
    el.setAttribute("data-agent", "public-demo");
    document.body.appendChild(el);

    // widget.js executes asynchronously — it may run *after* this cleanup
    // (e.g. user logs in while the script is still loading), resurrecting the
    // launcher on the dashboard. Sweep immediately AND once more on a delay to
    // catch that race, and reset its load-guard so it re-initializes when the
    // landing page remounts later in the SPA session.
    const sweep = () => {
      document.getElementById("wasil-widget-root")?.remove();
      document.head.querySelectorAll("style").forEach((s) => {
        if ((s.textContent ?? "").includes("#wasil-widget-root")) s.remove();
      });
      (window as unknown as { __wasilWidgetLoaded?: boolean }).__wasilWidgetLoaded = false;
    };
    const late = window.setTimeout(() => {
      if (disposed) sweep();
    }, 250);
    return () => {
      disposed = true;
      window.clearTimeout(late);
      sweep();
    };
  }, []);
  return null;
}

function LandingWithDemo() {
  return (
    <>
      <Landing />
      <PublicDemoWidget />
    </>
  );
}

export default function Page() {
  const [qc] = React.useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: { retry: 1, refetchOnWindowFocus: false },
        },
      }),
  );
  return (
    <QueryClientProvider client={qc}>
      <ThemeProvider attribute="class" defaultTheme="light" enableSystem={false} disableTransitionOnChange>
        <I18nProvider>
          <AppGate />
        </I18nProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}
