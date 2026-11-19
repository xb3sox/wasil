import type { PlanId } from "./types";

// Pricing is intentionally configurable, not hardcoded business truth.
// Prices in SAR, monthly billing, VAT displayed separately at checkout (ZATCA review pending).
export interface PlanDef {
  id: PlanId;
  nameAr: string;
  nameEn: string;
  priceSAR: number;
  agents: number;
  members: number;
  messagesPerMonth: number;
  knowledgeSources: number;
  popular?: boolean;
  featuresAr: string[];
  featuresEn: string[];
}

export const PLANS: Record<Exclude<PlanId, "ENTERPRISE">, PlanDef> & { ENTERPRISE: PlanDef } = {
  TRIAL: {
    id: "TRIAL",
    nameAr: "التجربة",
    nameEn: "Trial",
    priceSAR: 0,
    agents: 2,
    members: 2,
    messagesPerMonth: 100,
    knowledgeSources: 5,
    featuresAr: [
      "وكيلان ذكيان",
      "100 رسالة شهريًا",
      "5 مصادر معرفة",
      "ويدجت الموقع + وضع تجريبي للواتساب",
      "صندوق وارد مشترك",
    ],
    featuresEn: [
      "2 AI agents",
      "100 messages / month",
      "5 knowledge sources",
      "Website widget + WhatsApp sandbox",
      "Shared inbox",
    ],
  },
  STARTER: {
    id: "STARTER",
    nameAr: "البداية",
    nameEn: "Starter",
    priceSAR: 149,
    agents: 3,
    members: 3,
    messagesPerMonth: 1000,
    knowledgeSources: 25,
    featuresAr: [
      "3 وكلاء أذكياء",
      "1,000 رسالة شهريًا",
      "25 مصدر معرفة",
      "تقارير أساسية",
      "3 أعضاء فريق",
    ],
    featuresEn: ["3 AI agents", "1,000 messages / month", "25 knowledge sources", "Basic analytics", "3 team members"],
  },
  GROWTH: {
    id: "GROWTH",
    nameAr: "النمو",
    nameEn: "Growth",
    priceSAR: 449,
    agents: 10,
    members: 10,
    messagesPerMonth: 5000,
    knowledgeSources: 100,
    popular: true,
    featuresAr: [
      "10 وكلاء أذكياء",
      "5,000 رسالة شهريًا",
      "100 مصدر معرفة",
      "تحليلات متقدمة وقياس الأداء",
      "10 أعضاء فريق",
    ],
    // ISSUE-118 honesty: "التقاط العملاء المحتملين وطلبات المواعيد" removed —
    // lead capture is available on every plan (not server-gated), so listing
    // it as a Growth differentiator implied a gate that doesn't exist.
    featuresEn: [
      "10 AI agents",
      "5,000 messages / month",
      "100 knowledge sources",
      "Advanced analytics",
      "10 team members",
    ],
  },
  BUSINESS: {
    id: "BUSINESS",
    nameAr: "الأعمال",
    nameEn: "Business",
    priceSAR: 999,
    agents: 25,
    members: 25,
    messagesPerMonth: 20000,
    knowledgeSources: 400,
    featuresAr: [
      "25 وكيلًا ذكيًا",
      "20,000 رسالة شهريًا",
      "400 مصدر معرفة",
      "سجل تدقيق كامل",
      "أولوية دعم",
      "25 عضو فريق",
    ],
    featuresEn: [
      "25 AI agents",
      "20,000 messages / month",
      "400 knowledge sources",
      "Full audit log",
      "Priority support",
      "25 team members",
    ],
  },
  ENTERPRISE: {
    id: "ENTERPRISE",
    nameAr: "المؤسسات",
    nameEn: "Enterprise",
    priceSAR: 0, // by quotation
    agents: 100,
    members: 100,
    messagesPerMonth: 200000,
    knowledgeSources: 2000,
    featuresAr: ["حدود مخصصة", "اتفاقية مستوى خدمة", "تكاملات خاصة", "بالحجز (تسعير مخصص)"],
    featuresEn: ["Custom limits", "SLA", "Custom integrations", "By quotation"],
  },
};

export function planOf(plan: string): PlanDef {
  return (PLANS as Record<string, PlanDef>)[plan] ?? PLANS.TRIAL;
}

// ── Billing truth (ISSUE-110 phase 3) ────────────────────────────────────────
// Three explicit, credential-driven modes — one honest answer per deployment:
//  - "live":        Stripe secret + prices configured → hosted checkout.
//  - "sandbox":     no provider credentials, non-production → local plan
//                   activation with no charge (legacy dev/demo behavior).
//  - "unavailable": no provider credentials IN PRODUCTION → paid activation
//                   is impossible; the UI shows a notice, disables activation
//                   buttons, promises no Stripe redirect, and points to sales.
export type BillingMode = "sandbox" | "live" | "unavailable";

/** Pure truth table — unit-tested; routes feed the real credential flags. */
export function billingModeOf(stripeConfigured: boolean, sandboxBilling: boolean): BillingMode {
  if (stripeConfigured) return "live";
  return sandboxBilling ? "sandbox" : "unavailable";
}

export function isSandboxBilling(): boolean {
  // SANDBOX-ONLY BILLING: self-serve plan upgrades activate without a real
  // charge. Live payments require a verified Saudi payment provider
  // (Moyasar/PayTabs/Tap) or Stripe (see isStripeConfigured()).
  //
  // F-01 (audit): this previously returned `true` unconditionally, so a
  // production deployment without billing credentials let any org ADMIN
  // self-upgrade to ENTERPRISE for free. Sandbox activation is now allowed
  // ONLY outside production — in production the subscribe route 503s for
  // non-TRIAL plans until a payment provider is configured (TRIAL stays
  // free by design). NODE_ENV is used directly because this module is
  // imported by client components too (server config is server-only).
  return process.env.NODE_ENV !== "production";
}
