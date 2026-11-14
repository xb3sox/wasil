import type { LeadDTO, LeadStatus } from "@/lib/types";

export const LEAD_STATUSES: LeadStatus[] = ["NEW", "QUALIFIED", "CONTACTED", "CONVERTED", "LOST"];

export function sourceLabel(lead: LeadDTO, t: (k: string) => string): string {
  switch (lead.source) {
    case "AGENT":
      return t("biz.leads.sourceAgent");
    case "MANUAL":
      return t("biz.leads.sourceManual");
    case "WIDGET":
      return t("biz.leads.sourceWidget");
    case "WHATSAPP":
    case "WHATSAPP_SIM":
      return t("biz.leads.sourceWhatsapp");
    case "CONVERSATION":
      return t("biz.leads.sourceConversation");
    default:
      return lead.source;
  }
}

// Loose client-side checks for the manual-add dialog — catching obvious typos
// only, not full RFC compliance (the server stays the source of truth).
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const PHONE_RE = /^\+?[0-9\s-]{8,20}$/;
