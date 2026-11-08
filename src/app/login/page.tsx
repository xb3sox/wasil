import type { Metadata } from "next";
import { cookies } from "next/headers";
import { AppProviders } from "@/components/app/app-root";
import { LoginView } from "@/components/marketing/login-view";

/**
 * Dedicated auth page (ISSUE-050 decision: page over dialog).
 *
 * The expert product-team review (PM / product design / staff engineering /
 * security / a11y — recorded in issues/closed/050-auth-dedicated-page.md)
 * chose a standalone route over the previous landing-page dialog: every flow
 * the panel hosts (signup with org, forgot, reset, 2FA, invite) is a
 * full-page-class flow, mobile dialog scrolling was already patched twice,
 * and a real URL gives shareable links, reliable password-manager autofill
 * and back-button semantics.
 *
 * Noindex: auth pages have no search value and must not outrank the landing.
 */
export async function generateMetadata(): Promise<Metadata> {
  const saved = (await cookies()).get("wasil_lang")?.value;
  const ar = saved !== "en";
  return {
    title: ar ? "تسجيل الدخول · واصل AI" : "Sign in · Wasil AI",
    description: ar
      ? "سجّل دخولك لإدارة وكلائك الأذكياء — واصل AI"
      : "Sign in to manage your AI agents — Wasil AI",
    robots: { index: false, follow: false },
    alternates: { canonical: "/login" },
  };
}

export default async function LoginPage() {
  const saved = (await cookies()).get("wasil_lang")?.value;
  const initialLang: "ar" | "en" = saved === "en" ? "en" : "ar";
  return (
    <AppProviders initialLang={initialLang}>
      <LoginView />
    </AppProviders>
  );
}
