"use client";
// Terminology law: every user-facing noun's canonical EN⇄AR pairing lives in
// ./GLOSSARY.md (ISSUE-107 P3-5) — new copy must follow it; scripts/
// i18n-check.ts bans the confusables mechanically.
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { core } from "./dicts/core";
import { marketing } from "./dicts/marketing";
import { agents } from "./dicts/agents";
import { inbox } from "./dicts/inbox";
import { ops } from "./dicts/ops";
import { crawler } from "./dicts/crawler";
import { wactions } from "./dicts/wactions";
import { sharepage } from "./dicts/sharepage";
import { exports } from "./dicts/exports";
import { shellfix } from "./dicts/shellfix";
import { settingsfix } from "./dicts/settingsfix";
import { datafix } from "./dicts/datafix";
import { inboxfix } from "./dicts/inboxfix";
import { authfix } from "./dicts/authfix";
import { platform } from "./dicts/platform";
import { chatfix } from "./dicts/chatfix";
import { mission } from "./dicts/mission";
import { uifix } from "./dicts/uifix";
import { onboarding } from "./dicts/onboarding";

export type Lang = "ar" | "en";

type Dict = Record<string, unknown>;

function deepMerge(target: Dict, src: Dict): Dict {
  const out: Dict = { ...target };
  for (const [k, v] of Object.entries(src)) {
    if (v && typeof v === "object" && !Array.isArray(v) && typeof out[k] === "object" && out[k] !== null) {
      out[k] = deepMerge(out[k] as Dict, v as Dict);
    } else {
      out[k] = v;
    }
  }
  return out;
}

const DICT_SOURCES = [core, marketing, agents, inbox, ops, crawler, wactions, sharepage, exports, shellfix, settingsfix, datafix, inboxfix, authfix, platform, chatfix, mission, uifix, onboarding];

function mergedDicts(lang: Lang): Dict {
  return DICT_SOURCES.reduce(
    (acc, d) => deepMerge(acc, (d as unknown as Record<Lang, Dict>)[lang]),
    {} as Dict,
  );
}

const DICTS: Record<Lang, Dict> = {
  ar: mergedDicts("ar"),
  en: mergedDicts("en"),
};

function lookup(dict: Dict, path: string): string | undefined {
  let cur: unknown = dict;
  for (const part of path.split(".")) {
    if (cur && typeof cur === "object" && part in (cur as Dict)) {
      cur = (cur as Dict)[part];
    } else {
      return undefined;
    }
  }
  return typeof cur === "string" ? cur : undefined;
}

/**
 * Arabic noun-number agreement for counts. Arabic picks the noun form by band:
 * 1 → singular ("عميل واحد" style copy), 3–10 → plural noun ("عملاء"), and
 * 0/2/11+ → singular noun ("عميل"). English has a single form, so callers pass
 * the base string for both `one` and `many` there. Pairs with `…Few` dict keys
 * (e.g. csat.rated / csat.ratedFew).
 */
export function pluralAr(n: number, forms: { one: string; few: string; many: string }): string {
  if (n === 1) return forms.one;
  if (n >= 3 && n <= 10) return forms.few;
  return forms.many;
}

interface I18nCtx {
  lang: Lang;
  dir: "rtl" | "ltr";
  setLang: (l: Lang) => void;
  t: (key: string, vars?: Record<string, string | number>) => string;
}

const Ctx = createContext<I18nCtx | null>(null);

// Strong bidi character class — A value containing any strong directional
// character (Latin brand/person names, Arabic names, …) is wrapped in FSI…PDI
// (U+2068/U+2069) so it stays a single directional run inside the surrounding
// sentence — otherwise Latin names embedded in Arabic reorder against the RTL
// text. The marks are zero-width and harmless in LTR/English strings. Values
// with at least one strong character (Arabic, Latin, Hebrew…) get the isolates
// so interpolated vars never flip the surrounding sentence direction —
// placement stays logical.
// Values with NO strong characters (pure digits/punctuation) are left bare:
// isolating them breaks the number run when a placeholder sits next to
// number-bonding punctuation — "{done}/{total}" would render "30/7" and
// "{used}/{limit}" likewise (verified: FSI/PDI interrupts the W4
// common-separator bonding of the Unicode bidi algorithm).
const STRONG_DIR_RE = /\p{L}/u;

export function I18nProvider({ children, initialLang = "ar" }: { children: React.ReactNode; initialLang?: Lang }) {
  const router = useRouter();
  // The server resolves the language from the wasil_lang cookie (page.tsx +
  // layout.tsx) so SSR already renders the right strings and direction —
  // no RTL flash, no post-hydration flip for saved-EN visitors.
  const [lang, setLangState] = useState<Lang>(initialLang);

  // Cookie-first reconciliation (ISSUE-109 A2-01): the legacy migration used
  // to adopt localStorage whenever it disagreed with the server's cookie —
  // which, on any cookie/LS divergence (cleared cookies, externally set
  // cookie, old tab), flipped the hydrated body to the LS locale while the
  // SSR'd <title>/meta stayed on the cookie locale: a mixed-language page.
  // Now: a present cookie is authoritative (LS is re-synced to it); LS is
  // only adopted when the cookie is ABSENT (the actual legacy case).
  const migrated = React.useRef(false);
  useEffect(() => {
    if (migrated.current) return;
    migrated.current = true;
    let saved: string | null = null;
    try {
      saved = window.localStorage.getItem("wasil_lang");
    } catch {
      /* private mode */
    }
    if (saved !== "ar" && saved !== "en") return;
    const hasCookie = document.cookie
      .split(";")
      .some((c) => c.trim().startsWith("wasil_lang="));
    if (saved === initialLang) return;
    if (hasCookie) {
      // Cookie present and authoritative — re-sync the stale LS copy so it
      // can never resurface as a conflicting preference later.
      try {
        window.localStorage.setItem("wasil_lang", initialLang);
      } catch {
        /* ignore */
      }
      return;
    }
    // Legacy adoption (no cookie yet): take the LS choice, persist it to the
    // cookie for future SSR, and refresh so server-rendered metadata
    // (<title>, og:*) follows the newly adopted locale.
    const id = window.setTimeout(() => {
      setLangState(saved as Lang);
      try {
        document.cookie = `wasil_lang=${saved}; path=/; max-age=31536000; samesite=lax`;
      } catch {
        /* ignore */
      }
      router.refresh();
    }, 0);
    return () => window.clearTimeout(id);
  }, [initialLang, router]);

  useEffect(() => {
    const dir = lang === "ar" ? "rtl" : "ltr";
    document.documentElement.lang = lang;
    document.documentElement.dir = dir;
  }, [lang]);

  const setLang = useCallback(
    (l: Lang) => {
      setLangState(l);
      try {
        localStorage.setItem("wasil_lang", l);
      } catch {
        /* private mode */
      }
      try {
        document.cookie = `wasil_lang=${l}; path=/; max-age=31536000; samesite=lax`;
      } catch {
        /* ignore */
      }
      // Server metadata follows the locale (ISSUE-109 A2-02): <title>,
      // og:* and friends are server-rendered from the cookie — without a
      // refresh the tab kept the previous language's title after a toggle.
      router.refresh();
    },
    [router],
  );

  const t = useCallback(
    (key: string, vars?: Record<string, string | number>) => {
      let s = lookup(DICTS[lang], key) ?? lookup(DICTS.ar, key) ?? key;
      // R4 (ISSUE-065): a raw-key leak means a dict drifted past the parity
      // test — surface it loudly in dev instead of rendering the key path.
      if (s === key && process.env.NODE_ENV !== "production") {
        // eslint-disable-next-line no-console -- intentional dev-only drift diagnostics (ISSUE-065)
        console.warn(`[i18n] missing key "${key}" (lang=${lang})`);
      }
      if (vars) {
        for (const [k, v] of Object.entries(vars)) {
          const value = String(v);
          s = s.replaceAll(
            `{${k}}`,
            STRONG_DIR_RE.test(value) ? `\u2068${value}\u2069` : value,
          );
        }
      }
      return s;
    },
    [lang],
  );

  const value = useMemo<I18nCtx>(() => ({ lang, dir: lang === "ar" ? "rtl" : "ltr", setLang, t }), [lang, setLang, t]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useI18n(): I18nCtx {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useI18n must be used inside I18nProvider");
  return ctx;
}
