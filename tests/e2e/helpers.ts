/**
 * ISSUE-135 / MS-16 — shared fixtures for the browser E2E journey harness.
 *
 * Laws:
 *  - Memory (D18): ONE browser at a time, serial journeys, no artifacts.
 *  - D18b: targets the live dev server (baseURL from playwright.config.ts);
 *    never boots a build.
 *  - Selector contract from ISSUE-023 (a11y pass — aria-labels are stable,
 *    Arabic-first): all user-visible labels below are dict strings, not
 *    guesses. If a dict key changes, the i18n:check parity gate flags the
 *    copy — specs fail loudly here before that drifts silently.
 */
import type { Browser, BrowserContext, Page } from "playwright/test";
import { expect } from "playwright/test";

export type Lang = "ar" | "en";
export type Theme = "light" | "dark";

/** Base URL the config resolved (cookie `url` field needs a valid origin). */
export const BASE_URL = process.env.E2E_BASE_URL ?? "http://localhost:3000";

/** Real seeded credentials (ensureDemoData — same ones the CI smoke uses). */
export const DEMO_EMAIL = "demo@wasil.ai";
export const DEMO_PASSWORD = "demo1234";

/** The demo widget agent's public share page (public-demo). */
export const DEMO_CHAT = "/chat/public-demo";

/** Dict-extracted selectors (AR face; EN variants inlined where used). */
export const SEL = {
  // landing (marketing.ts)
  heroAria: {
    ar: "موظف ذكي يعمل 24/7 في خدمة عملائك",
    en: "Your AI employee answers 24/7",
  } as Record<Lang, string>,
  navStart: { ar: "ابدأ مجانًا", en: "Start free" } as Record<Lang, string>,
  // auth (core.ts / auth panel ids)
  emailField: "#auth-email",
  passwordField: "#auth-password",
  passwordError: "#auth-password-error",
  formError: "#auth-error",
  submit: { ar: "تسجيل الدخول", en: "Sign in" } as Record<Lang, string>,
  // app shell (core.ts a11y.mainNav)
  mainNav: { ar: "التنقل الرئيسي", en: "Main navigation" } as Record<Lang, string>,
  // inbox (core.ts nav.inbox + inbox.ts / inboxfix.ts)
  inboxAside: { ar: "المحادثات", en: "Inbox" } as Record<Lang, string>,
  composer: { ar: "اكتب ردك…", en: "Write your reply…" } as Record<Lang, string>,
  sendReply: { ar: "إرسال الرسالة", en: "Send message" } as Record<Lang, string>,
  moreActions: { ar: "إجراءات إضافية", en: "More actions" } as Record<Lang, string>,
  resolve: { ar: "تم الحل", en: "Resolve" } as Record<Lang, string>,
  resolveTitle: { ar: "إنهاء المحادثة؟", en: "Resolve conversation?" } as Record<Lang, string>,
  resolvedBanner: {
    ar: "تم حل هذه المحادثة",
    en: "This conversation has been resolved",
  } as Record<Lang, string>,
  // chat share page (sharepage.ts)
  chatComposer: "#wasil-composer",
  chatSend: { ar: "إرسال", en: "Send" } as Record<Lang, string>,
} as const;

export interface MatrixCase {
  lang: Lang;
  theme: Theme;
  mobile: boolean;
}

/** The full MS-16 landing matrix: 2 langs × 2 themes × 2 viewports. */
export const LANDING_MATRIX: MatrixCase[] = [
  { lang: "ar", theme: "light", mobile: false },
  { lang: "ar", theme: "light", mobile: true },
  { lang: "ar", theme: "dark", mobile: false },
  { lang: "ar", theme: "dark", mobile: true },
  { lang: "en", theme: "light", mobile: false },
  { lang: "en", theme: "light", mobile: true },
  { lang: "en", theme: "dark", mobile: false },
  { lang: "en", theme: "dark", mobile: true },
];

/**
 * Fresh context preset for a matrix cell. Lang rides the `wasil_lang`
 * cookie (the layout's own source of truth — D11). Theme rides the SAME
 * mechanism the app's own toggle uses (next-themes `setTheme` → the
 * `theme` localStorage key → `class="dark"` on <html>): the pinned
 * defaultTheme="light" deliberately overrides the OS preference for fresh
 * visitors, so emulating colorScheme alone never flips the class — the
 * localStorage key is how a user who CHOSE dark arrives. colorScheme is
 * still emulated to mirror the OS preference consistently. Mobile =
 * 390×844 (AGENTS.md styling law's narrowest breakpoint).
 */
export async function matrixContext(
  browser: Browser,
  c: MatrixCase
): Promise<BrowserContext> {
  const ctx = await browser.newContext({
    colorScheme: c.theme,
    viewport: c.mobile ? { width: 390, height: 844 } : { width: 1280, height: 800 },
    isMobile: c.mobile,
    hasTouch: c.mobile,
  });
  await ctx.addCookies([{ name: "wasil_lang", value: c.lang, url: BASE_URL }]);
  // next-themes reads localStorage on first paint (before page scripts) —
  // the init script guarantees the key exists before hydration.
  await ctx.addInitScript((theme) => {
    try {
      window.localStorage.setItem("theme", theme);
    } catch {
      /* storage unavailable — cell degrades to the default theme */
    }
  }, c.theme);
  return ctx;
}

/**
 * Real `/api/auth/login` via the page's request context (the CI smoke's
 * production-honest session path). Returns the raw `wasil_session` cookie
 * value for `context.addCookies` — used by journey specs whose login UI leg
 * belongs to auth.spec.ts, not repeated here.
 */
export async function loginViaApi(page: Page, email = DEMO_EMAIL, password = DEMO_PASSWORD): Promise<string> {
  const res = await page.request.post("/api/auth/login", {
    data: { email, password },
    headers: { "content-type": "application/json" },
  });
  expect(res.status(), "credential login must succeed (seeded demo workspace)").toBe(200);
  const cookies = res.headersArray().filter((h) => h.name.toLowerCase() === "set-cookie");
  const session = cookies
    .flatMap((h) => h.value.split("\n"))
    .find((v) => v.startsWith("wasil_session="));
  if (!session) throw new Error("login response carried no wasil_session cookie");
  const value = session.slice("wasil_session=".length).split(";")[0];
  if (!value) throw new Error("wasil_session cookie was empty");
  return value;
}

/** Attach an already-minted session to a context (server renders AppRoot). */
export async function attachSession(ctx: BrowserContext, token: string): Promise<void> {
  await ctx.addCookies([{ name: "wasil_session", value: token, url: BASE_URL }]);
}

/** Collect uncaught page errors; returns the (mutable) log + a checker. */
export function pageErrorSink(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (err) => errors.push(String(err)));
  return {
    expectEmpty(label: string) {
      expect(errors, `${label}: no uncaught page errors`).toEqual([]);
    },
  };
}

/** Navigation that tolerates SSE (hero console / chat keep sockets open). */
export async function open(page: Page, path: string): Promise<void> {
  await page.goto(path, { waitUntil: "domcontentloaded" });
}

/**
 * Memory-law settle (D18 / watchdog v5): the dev server's Turbopack compile
 * bursts can outrun the watchdog's 15s RSS samples — the kernel OOM-killer
 * fires first (observed: anon 2.88GB during a first-hit inbox-view compile
 * with zero settling). Same discipline the a11y scanners use
 * (A11Y_SETTLE): let the guard sample and the compile burst drain between
 * page classes. Default 2.5s; E2E_SETTLE overrides.
 */
export async function settle(ms = Number(process.env.E2E_SETTLE ?? 2500)): Promise<void> {
  if (ms > 0) await new Promise((r) => setTimeout(r, ms));
}
