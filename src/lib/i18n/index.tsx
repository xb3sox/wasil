"use client";
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { core } from "./dicts/core";
import { marketing } from "./dicts/marketing";
import { agents } from "./dicts/agents";
import { inbox } from "./dicts/inbox";
import { ops } from "./dicts/ops";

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

const DICTS: Record<Lang, Dict> = {
  ar: deepMerge(core.ar as unknown as Dict, deepMerge(marketing.ar as unknown as Dict, deepMerge(agents.ar as unknown as Dict, deepMerge(inbox.ar as unknown as Dict, ops.ar as unknown as Dict)))),
  en: deepMerge(core.en as unknown as Dict, deepMerge(marketing.en as unknown as Dict, deepMerge(agents.en as unknown as Dict, deepMerge(inbox.en as unknown as Dict, ops.en as unknown as Dict)))),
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

interface I18nCtx {
  lang: Lang;
  dir: "rtl" | "ltr";
  setLang: (l: Lang) => void;
  t: (key: string, vars?: Record<string, string | number>) => string;
}

const Ctx = createContext<I18nCtx | null>(null);

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<Lang>("ar");

  useEffect(() => {
    const saved = typeof window !== "undefined" ? (localStorage.getItem("wasil_lang") as Lang | null) : null;
    if (saved === "ar" || saved === "en") {
      // defer restore (avoids sync setState in effect and hydration mismatch)
      const id = window.setTimeout(() => setLangState(saved), 0);
      return () => window.clearTimeout(id);
    }
  }, []);

  useEffect(() => {
    const dir = lang === "ar" ? "rtl" : "ltr";
    document.documentElement.lang = lang;
    document.documentElement.dir = dir;
  }, [lang]);

  const setLang = useCallback((l: Lang) => {
    setLangState(l);
    try {
      localStorage.setItem("wasil_lang", l);
    } catch {
      /* private mode */
    }
  }, []);

  const t = useCallback(
    (key: string, vars?: Record<string, string | number>) => {
      let s = lookup(DICTS[lang], key) ?? lookup(DICTS.ar, key) ?? key;
      if (vars) {
        for (const [k, v] of Object.entries(vars)) {
          s = s.replaceAll(`{${k}}`, String(v));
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
