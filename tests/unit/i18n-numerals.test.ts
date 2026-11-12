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

/**
 * Audit R4 (ISSUE-065, R4B-02): the product standardizes on Western digits in
 * every runtime formatter (`ar-SA-u-nu-latn` in src/lib/format.ts) so numbers
 * stay consistent on-screen across locales. Five AR dict values still carried
 * hardcoded Arabic-Indic digits (٠-٩), producing mixed numeral systems on the
 * marketing chart and auth screens. This pins: AR dict values must never
 * embed Arabic-Indic digits — interpolation uses Latin digits everywhere.
 */

const DICTS: Record<string, unknown> = {
  core, marketing, agents, inbox, ops, crawler, wactions, sharepage,
  exports, shellfix, settingsfix, datafix, inboxfix, authfix, platform,
};

const ARABIC_INDIC = /[٠-٩]/;

function collectValues(obj: unknown, prefix = ""): Array<{ key: string; value: string }> {
  if (obj === null || obj === undefined) return [];
  if (typeof obj === "string") return [{ key: prefix, value: obj }];
  if (typeof obj !== "object") return [];
  return Object.entries(obj as Record<string, unknown>).flatMap(([k, v]) =>
    collectValues(v, prefix ? `${prefix}.${k}` : k),
  );
}

describe("i18n numerals (R4 ISSUE-065)", () => {
  for (const [name, dict] of Object.entries(DICTS)) {
    it(`${name}: AR values use Western digits (nu-latn), not Arabic-Indic`, () => {
      const ar = (dict as { ar: Record<string, unknown> }).ar;
      const offenders = collectValues(ar).filter((v) => ARABIC_INDIC.test(v.value));
      expect(
        offenders.map((o) => `${o.key} = "${o.value}"`),
        `Arabic-Indic digits found — rewrite with Western digits to match the nu-latn standard`,
      ).toEqual([]);
    });
  }
});
