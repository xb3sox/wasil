import { cookies } from "next/headers";
import AppRoot, { LandingRoot } from "@/components/app/app-root";
import { SESSION_COOKIE } from "@/lib/server/auth";
import { buildLandingJsonLd } from "@/lib/server/seo";

/**
 * Server component with two render paths, decided by session-cookie presence:
 *
 *  - Signed out (no wasil_session cookie): LandingRoot — the marketing
 *    landing SERVER-RENDERS, so crawlers index the full content instead of
 *    the previous loader-first SPA shell (ISSUE-070), plus a JSON-LD @graph
 *    (Organization / WebSite / SoftwareApplication / FAQPage) built from the
 *    same dict and plans the page renders. The client still revalidates the
 *    session via the ["me"] query (LandingGate) — cookie presence is checked
 *    here, validity is always verified against the server.
 *
 *  - Signed in (cookie present): AppRoot — the unchanged SPA gate (loader →
 *    me query → dashboard). A stale/invalid cookie degrades exactly as
 *    before: the gate's me query resolves signed-out and renders the landing.
 *
 * The UI language follows the wasil_lang cookie (same source as lang/dir on
 * <html> in layout.tsx) — no flash either way. ISSUE-127: EN-first default
 * for first-time visitors; AR renders for saved-AR visitors.
 */
export default async function Page() {
  const jar = await cookies();
  const saved = jar.get("wasil_lang")?.value;
  const initialLang: "ar" | "en" = saved === "ar" ? "ar" : "en";
  const hasSessionCookie = Boolean(jar.get(SESSION_COOKIE)?.value);
  const jsonLd = buildLandingJsonLd(initialLang);

  return (
    <>
      {/* Inert structured data for crawlers — FAQ answers and plan prices come
          from the same dictionary/plans the landing renders (pinned by
          tests/unit/seo-jsonld.test.ts). */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLd }}
      />
      {hasSessionCookie ? (
        <AppRoot initialLang={initialLang} />
      ) : (
        <LandingRoot initialLang={initialLang} />
      )}
    </>
  );
}
