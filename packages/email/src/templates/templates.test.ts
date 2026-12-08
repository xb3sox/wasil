import { describe, expect, it } from "vitest";

import { EmailTemplate } from "../types";
import { getTemplate, templates } from "./index";

import type { EmailVariables } from "../types";

const URL = "https://app.wasil.example/dashboard";

/** Sample variables for the lifecycle set (issue #127). */
const lifecycle = {
  [EmailTemplate.WELCOME]: { url: URL },
  [EmailTemplate.TRIAL_ENDING]: { url: URL, endsOn: "12 January 2030" },
  [EmailTemplate.QUOTA_WARNING]: { url: URL, used: "800", limit: "1,000" },
  [EmailTemplate.QUOTA_REACHED]: { url: URL },
  [EmailTemplate.HANDOFF_WAITING]: { url: URL, agent: "Al Reef Store" },
  [EmailTemplate.PAYMENT_FAILED]: { url: URL, amount: "SAR 449", plan: "Pro" },
  [EmailTemplate.PAYMENT_RECEIPT]: {
    url: URL,
    amount: "SAR 449",
    plan: "Pro",
    paidOn: "5 December 2026",
  },
  [EmailTemplate.PRICE_CHANGE]: {
    url: URL,
    previousAmount: "SAR 89.00",
    amount: "SAR 99.00",
    renewsOn: "5 January 2027",
  },
  [EmailTemplate.RENEWAL_OVERDUE]: {
    url: URL,
    amount: "99.00 SAR",
    downgradesOn: "12 January 2027",
  },
  [EmailTemplate.PLAN_DOWNGRADED]: { url: URL },
  [EmailTemplate.EXPORT_READY]: { url: URL, expiresOn: "12 December 2026" },
  [EmailTemplate.SECURITY_ALERT]: {
    url: URL,
    device: "Chrome on macOS",
    time: "5 December 2026, 10:00",
  },
} satisfies Partial<EmailVariables>;

type LifecycleTemplate = keyof typeof lifecycle;

const LIFECYCLE = Object.keys(lifecycle) as LifecycleTemplate[];
const LOCALES = [
  { locale: "ar", dir: "rtl" },
  { locale: "en", dir: "ltr" },
] as const;

const EMOJI = /\p{Extended_Pictographic}/u;
const BUTTON = /data-email-button/g;

const render = (id: LifecycleTemplate, locale: string) =>
  getTemplate({ id, locale, variables: lifecycle[id] });

describe("lifecycle email templates", () => {
  it("are all registered", () => {
    for (const id of LIFECYCLE) expect(templates[id]).toBeDefined();
  });

  describe.each(LOCALES)("$locale", ({ locale, dir }) => {
    it.each(LIFECYCLE)(
      "%s renders with lang, dir and a text twin",
      async (id) => {
        const { html, text } = await render(id, locale);

        expect(html).toMatch(new RegExp(`<html[^>]*lang="${locale}"`));
        expect(html).toMatch(new RegExp(`<html[^>]*dir="${dir}"`));
        expect(text).toContain(URL);
        expect(text.trim().length).toBeGreaterThan(0);
      },
    );

    it.each(LIFECYCLE)("%s shows logo and support address", async (id) => {
      const { html } = await render(id, locale);

      expect(html).toContain("https://app.wasil.example/images/logo.png");
      expect(html).toMatch(
        /<a[^>]*dir="ltr"[^>]*href="mailto:support@wasil\.example"|<a[^>]*href="mailto:support@wasil\.example"[^>]*dir="ltr"/,
      );
    });

    it.each(LIFECYCLE)("%s links the help centre", async (id) => {
      const { html, text } = await render(id, locale);

      expect(html).toContain(`href="https://app.wasil.example/${locale}/docs"`);
      expect(text).toContain(`https://app.wasil.example/${locale}/docs`);
    });

    it.each(LIFECYCLE)("%s has one primary button and no emoji", async (id) => {
      const { html, text, subject } = await render(id, locale);

      expect(html.match(BUTTON)).toHaveLength(1);
      expect(EMOJI.test(subject)).toBe(false);
      expect(EMOJI.test(text)).toBe(false);
    });

    it.each(LIFECYCLE)(
      "%s subject follows the microcopy standard",
      async (id) => {
        const { subject } = await render(id, locale);

        expect(subject.trim()).toBe(subject);
        expect(subject.length).toBeGreaterThan(0);
        expect(subject.length).toBeLessThanOrEqual(60);
        // No exclamation marks, no trailing period, no unfilled variables.
        expect(subject).not.toMatch(/[!！.]$|!/);
        expect(subject).not.toMatch(/\{\{|\}\}/);
      },
    );
  });

  it.each(LIFECYCLE)("%s subject is translated", async (id) => {
    const ar = await render(id, "ar");
    const en = await render(id, "en");

    expect(ar.subject).not.toBe(en.subject);
    expect(ar.subject).toMatch(/\p{Script=Arabic}/u);
  });
});

describe("existing templates", () => {
  it.each(LOCALES)("set dir for $locale", async ({ locale, dir }) => {
    const { html } = await getTemplate({
      id: EmailTemplate.CONFIRM_EMAIL,
      locale,
      variables: { url: URL },
    });

    expect(html).toMatch(new RegExp(`<html[^>]*dir="${dir}"`));
  });
});
