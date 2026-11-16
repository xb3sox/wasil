import { describe, expect, it } from "vitest";
import { core } from "@/lib/i18n/dicts/core";
import { marketing } from "@/lib/i18n/dicts/marketing";
import { agents } from "@/lib/i18n/dicts/agents";
import { inbox } from "@/lib/i18n/dicts/inbox";
import { ops } from "@/lib/i18n/dicts/ops";
import { crawler } from "@/lib/i18n/dicts/crawler";
import { wactions } from "@/lib/i18n/dicts/wactions";
import { sharepage } from "@/lib/i18n/dicts/sharepage";
import { exports } from "@/lib/i18n/dicts/exports";
import { shellfix } from "@/lib/i18n/dicts/shellfix";
import { settingsfix } from "@/lib/i18n/dicts/settingsfix";
import { datafix } from "@/lib/i18n/dicts/datafix";
import { inboxfix } from "@/lib/i18n/dicts/inboxfix";
import { authfix } from "@/lib/i18n/dicts/authfix";
import { platform } from "@/lib/i18n/dicts/platform";
import { chatfix } from "@/lib/i18n/dicts/chatfix";
import { mission } from "@/lib/i18n/dicts/mission";
import { uifix } from "@/lib/i18n/dicts/uifix";

/**
 * Audit r2 (R2-E work order, P2 — measured manually during the audit: AR 1206
 * = EN 1206 across 15 dicts, but nothing pinned it). The i18n fallback chain
 * (lang → ar → raw key) masks drift at runtime, so a missing EN key ships
 * silently. This pins:
 *  1. per-dict AR leaf-key set ≡ EN leaf-key set (deep);
 *  2. {placeholder} sets match per key between AR and EN;
 *  3. no empty strings on either side.
 */

const DICTS: Record<string, { ar: Record<string, unknown>; en: Record<string, unknown> }> = {
  core, marketing, agents, inbox, ops, crawler, wactions, sharepage,
  exports, shellfix, settingsfix, datafix, inboxfix, authfix, platform,
  // ISSUE-101: the parity guard must cover EVERY dict merged by index.tsx —
  // chatfix/mission predate this pin, uifix ships with the B4/B6 wave.
  chatfix, mission, uifix,
};

function leafKeys(obj: unknown, prefix = ""): string[] {
  if (obj === null || obj === undefined) return [prefix];
  if (typeof obj !== "object") return [prefix];
  return Object.entries(obj as Record<string, unknown>).flatMap(([k, v]) =>
    leafKeys(v, prefix ? `${prefix}.${k}` : k),
  );
}

function leaves(obj: unknown, prefix = ""): Map<string, string> {
  const out = new Map<string, string>();
  if (typeof obj === "string") {
    out.set(prefix, obj);
    return out;
  }
  if (obj && typeof obj === "object") {
    for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
      for (const [p, s] of leaves(v, prefix ? `${prefix}.${k}` : k)) out.set(p, s);
    }
  }
  return out;
}

const PLACEHOLDER = /\{(\w+)\}/g;

describe("i18n AR/EN dict parity", () => {
  it.each(Object.keys(DICTS))("dict %s: AR and EN leaf-key sets are identical", (name) => {
    const { ar, en } = DICTS[name];
    expect(new Set(leafKeys(en))).toEqual(new Set(leafKeys(ar)));
  });

  it.each(Object.keys(DICTS))("dict %s: {placeholder} sets match per key", (name) => {
    const { ar, en } = DICTS[name];
    const arLeaves = leaves(ar);
    const enLeaves = leaves(en);
    for (const [key, value] of arLeaves) {
      const a = [...value.matchAll(PLACEHOLDER)].map((m) => m[1]).sort();
      const e = [...(enLeaves.get(key) ?? "").matchAll(PLACEHOLDER)].map((m) => m[1]).sort();
      expect(e, `placeholder drift at ${name}/${key}`).toEqual(a);
    }
  });

  it.each(Object.keys(DICTS))("dict %s: no empty strings on either side", (name) => {
    const { ar, en } = DICTS[name];
    for (const [, value] of leaves(ar)) expect(value.trim().length, `${name} AR empty at key`).toBeGreaterThan(0);
    for (const [, value] of leaves(en)) expect(value.trim().length, `${name} EN empty at key`).toBeGreaterThan(0);
  });
});
