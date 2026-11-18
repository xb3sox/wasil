import { cookies } from "next/headers";

/**
 * Server-side UI language for route-level surfaces that render OUTSIDE the
 * I18nProvider (loading.tsx, not-found.tsx — AppRoot lives in page.tsx).
 * Reads the same `wasil_lang` cookie layout.tsx uses for <html lang/dir>;
 * Arabic is the default when the cookie is absent.
 *
 * ISSUE-107 P2-3: extracted so every such surface shares ONE map instead of
 * re-deriving the ternary per file (the not-found.tsx COPY pattern, shrunk).
 */
export async function serverUiLang(): Promise<"ar" | "en"> {
  const saved = (await cookies()).get("wasil_lang")?.value;
  return saved === "en" ? "en" : "ar";
}

/** Bilingual sr-only loading announcement (role="status" label). */
export const LOADING_LABEL = { ar: "جارٍ التحميل…", en: "Loading…" } as const;
