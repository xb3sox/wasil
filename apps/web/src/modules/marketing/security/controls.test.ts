import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { SECURITY_CONTROLS, SUB_PROCESSORS } from "./controls";

const REPO_ROOT = fileURLToPath(new URL("../../../../../../", import.meta.url));
const LOCALES = ["ar", "en"] as const;

/** Compliance names and "compliant" wording; none ships until a claim flag backs it. */
const COMPLIANCE_WORDING =
  /\b(PDPL|ZATCA|SOC ?2|ISO)\b|certif|complian|نظام حماية البيانات|هيئة الزكاة|فاتورة|متوافق|امتثال|شهادة|معتمد/i;

interface SecurityCopy {
  controls: Record<string, { title: string; body: string }>;
  [key: string]: unknown;
}

const readSecurityCopy = (locale: string): SecurityCopy => {
  const file = `${REPO_ROOT}packages/i18n/src/translations/${locale}/marketing.json`;
  const json = JSON.parse(readFileSync(file, "utf8")) as {
    security: SecurityCopy;
  };
  return json.security;
};

describe("security page controls", () => {
  const allEvidence = SECURITY_CONTROLS.flatMap((control) => control.evidence);

  it("backs every control with evidence files that exist", () => {
    expect(SECURITY_CONTROLS.length).toBeGreaterThan(0);
    expect(
      allEvidence.filter((path) => !existsSync(`${REPO_ROOT}${path}`)),
    ).toEqual([]);
  });

  it("lists every control in the evidence table of MARKETING_HONESTY.md", () => {
    const doc = readFileSync(`${REPO_ROOT}docs/MARKETING_HONESTY.md`, "utf8");
    const keys = SECURITY_CONTROLS.map((control) => `\`${control.key}\``);
    expect(keys.filter((key) => !doc.includes(key))).toEqual([]);
    expect(allEvidence.filter((path) => !doc.includes(path))).toEqual([]);
  });

  it.each(LOCALES)("has %s copy for every control", (locale) => {
    const copy = readSecurityCopy(locale);
    const missing = SECURITY_CONTROLS.filter(
      ({ key }) => !copy.controls[key]?.title || !copy.controls[key]?.body,
    );
    expect(missing).toEqual([]);
  });

  it.each(LOCALES)("has no compliance wording in %s copy", (locale) => {
    expect(JSON.stringify(readSecurityCopy(locale))).not.toMatch(
      COMPLIANCE_WORDING,
    );
  });

  it("lists sub-processors with a name, purpose and location", () => {
    for (const processor of SUB_PROCESSORS) {
      expect(processor.name.trim()).not.toBe("");
      expect(processor.purpose.ar.trim()).not.toBe("");
      expect(processor.purpose.en.trim()).not.toBe("");
      expect(processor.location.trim()).not.toBe("");
    }
  });
});
