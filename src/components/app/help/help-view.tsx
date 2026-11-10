"use client";
import * as React from "react";
import {
  Bot, Code2, CreditCard, LifeBuoy, Plug, Rocket, SearchX, ShieldCheck, Users,
} from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { useApp, can } from "@/lib/store";
import { Button } from "@/components/ui/button";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { EmptyState, SearchField, IconChip } from "@/components/shared/ui-bits";
import { HELP_CATEGORIES } from "@/components/app/help/help-faq";
import { cn } from "@/lib/utils";

/**
 * In-app Help Center view — the industry-standard self-service pattern
 * (search-first, task-categorized, human escalation, contextual actions):
 *  1. Search box filters every answer live — users type questions, not scan lists.
 *  2. FAQs grouped by task category, not a flat wall of 8 questions.
 *  3. Quick-action cards jump straight into the product (agents/channels/billing)
 *     so the help center guides, not just explains.
 *  4. Contact-support escalation stays visible even when nothing matches.
 */

type Faq = { q: string; a: string };
type Cat = { id: string; icon: React.ComponentType<{ className?: string }>; title: string; faqs: Faq[] };

/** FAQ content lives in help-faq.ts (single source of truth shared with the
 *  public /help route — ISSUE-060 / DS-22); icons are this view's concern. */
const CATEGORY_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  start: Rocket,
  channels: Plug,
  team: Users,
  billing: CreditCard,
  security: ShieldCheck,
  dev: Code2,
};
const CATEGORIES: Record<"ar" | "en", Cat[]> = {
  ar: HELP_CATEGORIES.ar.map((c) => ({ ...c, icon: CATEGORY_ICONS[c.id] ?? LifeBuoy })),
  en: HELP_CATEGORIES.en.map((c) => ({ ...c, icon: CATEGORY_ICONS[c.id] ?? LifeBuoy })),
};

const COPY = {
  ar: {
    title: "مركز المساعدة",
    sub: "ابحث أو تصفّح الأسئلة حسب الموضوع.",
    searchPh: "ابحث في الأسئلة الشائعة…",
    searchLabel: "البحث في مركز المساعدة",
    clear: "مسح",
    quick: "إجراءات سريعة",
    qaAgents: "إدارة الوكلاء",
    qaAgentsSub: "أنشئ وكيلًا أو عدّل معرفته",
    qaChannels: "ربط القنوات",
    qaChannelsSub: "ويدجت الموقع وواتساب",
    qaBilling: "الاشتراك والفواتير",
    qaBillingSub: "الخطط والحصة الشهرية",
    noResults: "لا نتائج مطابقة",
    noResultsSub: "جرّب كلمات أخرى أو راسل الدعم.",
    contact: "لم تجد ما تبحث عنه؟",
    contactSub: "فريق واصل يرد على بريدك خلال يوم عمل.",
    contactBtn: "مراسلة الدعم",
  },
  en: {
    title: "Help Center",
    sub: "Search or browse by topic.",
    searchPh: "Search the FAQs…",
    searchLabel: "Search the help center",
    clear: "Clear search",
    quick: "Quick actions",
    qaAgents: "Manage agents",
    qaAgentsSub: "Create an agent or edit its knowledge",
    qaChannels: "Connect channels",
    qaChannelsSub: "Website widget and WhatsApp",
    qaBilling: "Billing & usage",
    qaBillingSub: "Plans and monthly quota",
    noResults: "No matching results",
    noResultsSub: "Try different keywords, or contact support.",
    contact: "Didn't find what you need?",
    contactSub: "We reply to your email within one business day.",
    contactBtn: "Contact support",
  },
} as const;

export function HelpView() {
  const { lang } = useI18n();
  const c = COPY[lang];
  const navigate = useApp((s) => s.navigate);
  const activeRole = useApp((s) => s.activeRole);
  const [query, setQuery] = React.useState("");
  const q = query.trim().toLowerCase();

  const categories = CATEGORIES[lang];
  const searching = q.length > 0;
  const hits: { cat: Cat; faq: Faq }[] = searching
    ? categories.flatMap((cat) => cat.faqs.filter((f) => f.q.toLowerCase().includes(q) || f.a.toLowerCase().includes(q)).map((faq) => ({ cat, faq })))
    : [];

  // Role-filtered: deep-linking a gated view just bounces back to Overview
  // with a toast — hide what the current role cannot actually open.
  const allQuick = [
    { icon: Bot, label: c.qaAgents, sub: c.qaAgentsSub, view: "agents" as const, minRole: "AGENT_MANAGER" as const },
    { icon: Plug, label: c.qaChannels, sub: c.qaChannelsSub, view: "channels" as const, minRole: "ADMIN" as const },
    { icon: CreditCard, label: c.qaBilling, sub: c.qaBillingSub, view: "billing" as const, minRole: "ADMIN" as const },
  ];
  const quick = allQuick.filter((a) => can(activeRole, a.minRole));

  return (
    <div className="mx-auto max-w-3xl">
      {/* PageHeader-consistent scale (text-xl → sm:text-2xl), like every view. */}
      <h1 className="text-xl font-bold tracking-tight rtl:tracking-normal sm:text-2xl">{c.title}</h1>
      <p className="mt-1 text-sm text-muted-foreground">{c.sub}</p>

      {/* 1 — Search first: filters every answer as you type (shared SearchField, ISSUE-059). */}
      <SearchField
        value={query}
        onChange={setQuery}
        placeholder={c.searchPh}
        label={c.searchLabel}
        clearLabel={c.clear}
        className="mt-5"
        inputClassName="h-11 rounded-xl"
      />

      {/* 3 — Contextual quick actions: help that acts, not just explains. */}
      {!searching && (
        <section aria-label={c.quick} className="mt-5">
          <div className="grid gap-3 sm:grid-cols-3">
            {quick.map((a) => (
              <button
                key={a.view}
                type="button"
                onClick={() => navigate(a.view)}
                className="group flex items-start gap-3 rounded-xl border bg-card p-4 text-start transition-colors hover:border-ring/40 hover:bg-accent focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
              >
                <IconChip icon={a.icon} size="sm" />
                <span className="min-w-0">
                  <span className="block text-sm font-semibold">{a.label}</span>
                  <span className="mt-0.5 block text-xs leading-relaxed text-muted-foreground">{a.sub}</span>
                </span>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* 2 — Categorized FAQs; while searching, a flat relevance list replaces the sections. */}
      {searching ? (
        <section className="mt-6" aria-live="polite">
          {hits.length > 0 ? (
            <div className="divide-y rounded-xl border bg-card">
              {hits.map(({ faq }, i) => (
                <Accordion key={i} type="single" collapsible className="w-full">
                  <AccordionItem value={`hit-${i}`} className="border-b-0">
                    <AccordionTrigger className="px-4 py-3.5 text-start text-sm font-semibold hover:no-underline">
                      {faq.q}
                    </AccordionTrigger>
                    <AccordionContent className="px-4 text-sm leading-relaxed text-muted-foreground">
                      {faq.a}
                    </AccordionContent>
                  </AccordionItem>
                </Accordion>
              ))}
            </div>
          ) : (
            <EmptyState
              icon={SearchX}
              title={c.noResults}
              description={c.noResultsSub}
              className="border border-dashed bg-card/50"
              action={
                <Button asChild variant="outline" size="sm" className="min-h-11 sm:min-h-8">
                  <a href="mailto:support@wasil.ai">{c.contactBtn}</a>
                </Button>
              }
            />
          )}
        </section>
      ) : (
        <div className="mt-6 flex flex-col gap-5">
          {categories.map((cat) => (
            <section key={cat.id} aria-label={cat.title}>
              <div className="mb-2 flex items-center gap-2 px-1">
                <cat.icon className="size-4 text-primary" aria-hidden />
                <h2 className="text-sm font-semibold">{cat.title}</h2>
                <span className="text-2xs tabular-nums text-muted-foreground">{cat.faqs.length}</span>
              </div>
              <div className="divide-y rounded-xl border bg-card">
                {cat.faqs.map((f, i) => (
                  <Accordion key={i} type="single" collapsible className="w-full">
                    <AccordionItem value={`q-${i}`} className="border-b-0">
                      <AccordionTrigger className="px-4 py-3.5 text-start text-sm font-semibold hover:no-underline">
                        {f.q}
                      </AccordionTrigger>
                      <AccordionContent className="px-4 text-sm leading-relaxed text-muted-foreground">
                        {f.a}
                      </AccordionContent>
                    </AccordionItem>
                  </Accordion>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}

      {/* 4 — Human escalation, always reachable at the end of the page. */}
      <section className={cn("mt-6 flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl border bg-primary/5 p-4 sm:p-5")}>
        <IconChip icon={LifeBuoy} size="lg" className="rounded-xl" />
        <div className="min-w-0 flex-1">
          <div className="text-sm font-semibold">{c.contact}</div>
          <div className="mt-0.5 text-xs text-muted-foreground" dir="auto">{c.contactSub}</div>
        </div>
        <Button asChild variant="outline" size="sm" className="min-h-11 sm:min-h-8">
          <a href="mailto:support@wasil.ai" dir="ltr">support@wasil.ai</a>
        </Button>
      </section>
    </div>
  );
}
