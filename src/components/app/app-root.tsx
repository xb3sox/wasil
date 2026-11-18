"use client";
import * as React from "react";
import dynamic from "next/dynamic";
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { DirectionProvider } from "@radix-ui/react-direction";
import { ThemeProvider } from "next-themes";
import { I18nProvider, useI18n } from "@/lib/i18n";
import { CloseLabelContext } from "@/components/ui/close-label";
import { api } from "@/lib/api";
import { Toaster } from "@/components/ui/sonner";
import { Landing } from "@/components/marketing/landing";
import { FullScreenLoader } from "@/components/app/full-screen-loader";

// The dashboard gate is code-split off the "/" entry (ISSUE-109 A3-12):
// statically importing AppGate here pulled the entire app tree (AppShell,
// recharts, markdown, table views — ~500KB+ gzip) into the landing's first
// load for every signed-out visitor and crawler. ssr:false is safe because
// AppGate's first paint was ALWAYS the FullScreenLoader (its ["me"] query
// resolves client-side) — the signed-in experience is byte-identical, and
// the loading fallback below is the very same component. The signed-out
// render is supplied as the `fallback` prop (the landing) so the
// stale-cookie degradation path keeps working.
const AppGate = dynamic(() => import("@/components/app/app-gate").then((m) => m.AppGate), {
  ssr: false,
  loading: () => <FullScreenLoader />,
});

/** Bridges the i18n locale into the stock dialog/sheet sr-only close label. */
function CloseLabelBridge({ children }: { children: React.ReactNode }) {
  const { t } = useI18n();
  return <CloseLabelContext.Provider value={t("common.close")}>{children}</CloseLabelContext.Provider>;
}

// Landing stays statically imported (NOT next/dynamic ssr:false): the
// signed-out path routes through LandingGate, which must SERVER-RENDER the
// landing so crawlers index the full marketing content — the previous
// loader-first SPA served an empty shell to bots (ISSUE-070).

/**
 * Toasts live INSIDE the theme + i18n providers (QA-03): sonner reads only
 * its explicit theme/dir props — mounted in layout.tsx it ignored the picked
 * theme and swiped/aligned LTR in the RTL-first UI. Position is top-center
 * (QA S2): the bottom-end corner covered the agent setup summary card and,
 * at ≤600px, sonner's RTL mobile CSS pulls corner-positioned toasters past
 * the screen edge (negative mobile offset). Top-center avoids both; the
 * toaster's z-index (999999999) keeps toasts above dialogs/sheets (z-50).
 */
function LocalizedToaster() {
  const { dir } = useI18n();
  return <Toaster dir={dir} position="top-center" />;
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
  // The dynamic AppGate carries the landing as its signed-out fallback: if
  // the session vanishes mid-visit (401 sweep), the gate degrades straight
  // back to the marketing page instead of a blank null.
  if (promoted) return <AppGate fallback={<LandingWithDemo />} />;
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
      {/* Stale/invalid session cookie: the gate's me query resolves signed-out
          and the landing takes over — identical to the pre-split behavior. */}
      <AppGate fallback={<LandingWithDemo />} />
    </AppProviders>
  );
}
