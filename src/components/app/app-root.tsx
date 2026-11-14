"use client";
import * as React from "react";
import { QueryClient, QueryClientProvider, useQuery, useQueryClient } from "@tanstack/react-query";
import { DirectionProvider } from "@radix-ui/react-direction";
import { ThemeProvider } from "next-themes";
import { I18nProvider, useI18n } from "@/lib/i18n";
import { CloseLabelContext } from "@/components/ui/close-label";
import { api, setUnauthorizedHandler, setActiveOrgClientId } from "@/lib/api";
import { useApp } from "@/lib/store";
import { AppShell } from "@/components/app/app-shell";
import { CreateOrgPanel } from "@/components/app/auth-panel";
import { Button } from "@/components/ui/button";
import { Toaster } from "@/components/ui/sonner";
import { BrandMark } from "@/components/shared/brand-mark";
import { Landing } from "@/components/marketing/landing";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { Spinner } from "@/components/ui/spinner";

function FullScreenLoader({ label }: { label?: string }) {
  const { t } = useI18n(); // F-18: loading must be announced to assistive tech
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-3 bg-background">
      {/* Real platform logo (was a hand-rolled Sparkles chip — ISSUE-048). */}
      <span className="animate-pulse">
        <BrandMark size={48} rounded="rounded-2xl" />
      </span>
      {label ? (
        <p className="text-sm text-muted-foreground">{label}</p>
      ) : (
        <div role="status" className="flex items-center justify-center">
          <span className="sr-only">{t("common.loading")}</span>
          <Spinner className="text-muted-foreground" />
        </div>
      )}
    </div>
  );
}

/** Bridges the i18n locale into the stock dialog/sheet sr-only close label. */
function CloseLabelBridge({ children }: { children: React.ReactNode }) {
  const { t } = useI18n();
  return <CloseLabelContext.Provider value={t("common.close")}>{children}</CloseLabelContext.Provider>;
}

// Landing is statically imported (NOT next/dynamic ssr:false): the signed-out
// path now routes through LandingGate, which must SERVER-RENDER the landing
// so crawlers index the full marketing content — the previous loader-first
// SPA served an empty shell to bots (ISSUE-070). A dynamic ssr:false import
// would drop the landing from SSR again; ssr:true would paint its loading
// fallback on the client before the chunk arrives, conflicting with the
// SSR'd markup (hydration mismatch). Cost: the marketing chunk joins the
// "/" bundle for everyone — signed-out visitors downloaded it right after
// hydration anyway; signed-in users pay one extra chunk on first load.

/**
 * Toasts live INSIDE the theme + i18n providers (QA-03): sonner reads only
 * its explicit theme/dir props — mounted in layout.tsx it ignored the picked
 * theme and swiped/aligned LTR in the RTL-first UI. Position mirrors to the
 * inline-end corner per language.
 */
function LocalizedToaster() {
  const { dir } = useI18n();
  return <Toaster dir={dir} position={dir === "rtl" ? "bottom-left" : "bottom-right"} />;
}

/**
 * Bridges the i18n direction into Radix primitives — dropdowns, selects and
 * popovers read the DirectionProvider (not document.dir) to pick their
 * collision/flip side, so they must follow the UI language explicitly.
 */
function RadixDirectionBridge({ children }: { children: React.ReactNode }) {
  const { dir } = useI18n();
  return <DirectionProvider dir={dir}>{children}</DirectionProvider>;
}

function AppGate() {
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
    // Generation token: every mount/cleanup bumps it so an already-downloaded
    // widget.js that executes late can detect the landing page is gone and abort
    // instead of resurrecting the launcher on the dashboard.
    const w = window as unknown as { __wasilWidgetGen?: number };
    w.__wasilWidgetGen = (w.__wasilWidgetGen || 0) + 1;
    const gen = w.__wasilWidgetGen;

    let disposed = false;
    const el = document.createElement("script");
    el.src = "/widget.js";
    el.async = true;
    el.setAttribute("data-agent", "public-demo");
    // Stamp the generation on the script tag itself: an async script that
    // executes AFTER this component unmounted would otherwise read the
    // already-bumped window.__wasilWidgetGen at execution time and pass the
    // staleness check (reading globals late always yields the latest value).
    el.setAttribute("data-gen", String(gen));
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
      // Sweep the script tags too: widget.js now treats a CONNECTED script tag
      // as proof the requesting mount is still alive (its staleness check —
      // the data-gen stamp alone races with async fetch). Removing the tags
      // here is what makes that signal correct: after unmount, any in-flight
      // script sees a detached tag and aborts instead of resurrecting the
      // launcher on the dashboard.
      document
        .querySelectorAll('script[data-agent="public-demo"]')
        .forEach((s) => s.remove());
      (window as unknown as { __wasilWidgetLoaded?: boolean }).__wasilWidgetLoaded = false;
    };
    const late = window.setTimeout(() => {
      if (disposed) sweep();
    }, 250);
    return () => {
      disposed = true;
      window.clearTimeout(late);
      w.__wasilWidgetGen = (w.__wasilWidgetGen || 0) + 1; // invalidate in-flight widget.js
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

/**
 * Signed-out root (page.tsx routes here when no session cookie exists at SSR
 * time). The landing renders immediately — the first paint is server-rendered
 * marketing content. A ["me"] query still revalidates client-side; if a valid
 * session appears despite the cookie being absent at SSR time (e.g. login
 * completed in another tab), promotion to the full AppGate takes over. That
 * path is loader-free: AppGate reuses this query's cache entry, so it renders
 * its resolved state on first render instead of the full-screen loader.
 */
function LandingGate() {
  const { data } = useQuery({
    queryKey: ["me"],
    queryFn: () => api.auth.me(),
    staleTime: 60_000,
    retry: 1,
  });
  const [promoted, setPromoted] = React.useState(false);
  React.useEffect(() => {
    if (data?.user) setPromoted(true);
  }, [data]);
  if (promoted) return <AppGate />;
  return <LandingWithDemo />;
}

/**
 * Provider stack + signed-out landing root — the SSR-visible entry for "/"
 * when no session cookie exists. Signed-in visitors route to AppRoot instead
 * (unchanged SPA gate). Same providers as the app: identical theme, i18n and
 * direction bridges, so the landing feels exactly like the product.
 */
export function LandingRoot({ initialLang }: { initialLang: "ar" | "en" }) {
  return (
    <AppProviders initialLang={initialLang}>
      <LandingGate />
    </AppProviders>
  );
}

/**
 * Shared provider stack for every top-level route (the app at "/" and the
 * dedicated /login page): query client, theme, i18n, Radix direction and the
 * dialog close-label bridge. One source of truth — /login must feel identical
 * to the app (same theme, direction, strings).
 */
export function AppProviders({
  initialLang,
  children,
}: {
  initialLang: "ar" | "en";
  children: React.ReactNode;
}) {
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
      {/* enableSystem (default true) honours the OS preference when the user
          has not picked a theme explicitly; defaultTheme stays "light" so
          first-paint matches the marketing pages. attribute="class" pairs with
          suppressHydrationWarning on <html> in layout.tsx (no SSR flash). */}
      <ThemeProvider attribute="class" defaultTheme="light" enableSystem disableTransitionOnChange>
        <I18nProvider initialLang={initialLang}>
          <RadixDirectionBridge>
            <CloseLabelBridge>{children}</CloseLabelBridge>
            <LocalizedToaster />
          </RadixDirectionBridge>
        </I18nProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}

export default function AppRoot({ initialLang }: { initialLang: "ar" | "en" }) {
  return (
    <AppProviders initialLang={initialLang}>
      <AppGate />
    </AppProviders>
  );
}
