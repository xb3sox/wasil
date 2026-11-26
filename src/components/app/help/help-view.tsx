"use client";
import * as React from "react";
import {
  Bot, Code2, CreditCard, LifeBuoy, Plug, Rocket, Search, SearchX, ShieldCheck, Users, X,
} from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { useApp, can } from "@/lib/store";
import { Button } from "@/components/ui/button";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { EmptyState, IconChip, PageHeader } from "@/components/shared/ui-bits";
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
 *
 * NOTE: COPY stays inline-bilingual here (migrating to the help dict risks
 * ar/en parity drift for zero behavior change — help.ts already carries a
 * partially overlapping set; do not double-source).
 */

type Faq = { q: string; a: string; syn?: string }; // mirrors HelpFaq (syn: P3-2 search metadata)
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

/** Wrap every occurrence of the (lowercased) query in a subtle <mark> so the
 *  hit answer shows WHY it matched. Case-insensitive via precomputed needle. */
function highlight(text: string, q: string): React.ReactNode {
  const needle = q.trim().toLowerCase();
  if (!needle) return text;
  const lower = text.toLowerCase();
  const parts: React.ReactNode[] = [];
  let from = 0;
  let key = 0;
  for (;;) {
    const idx = lower.indexOf(needle, from);
    if (idx === -1) break;
    if (idx > from) parts.push(text.slice(from, idx));
    parts.push(
      <mark key={key++} className="rounded-sm bg-primary/15 px-0.5 text-foreground">
        {text.slice(idx, idx + needle.length)}
      </mark>,
    );
    from = idx + needle.length;
  }
  if (from < text.length) parts.push(text.slice(from));
  return parts;
}

export function HelpView() {
  const { lang } = useI18n();
  const c = COPY[lang];
  const navigate = useApp((s) => s.navigate);
  const activeRole = useApp((s) => s.activeRole);
  const [query, setQuery] = React.useState("");
  const q = query.trim().toLowerCase();

  const categories = CATEGORIES[lang];
  // ISSUE-107 P3-2 — haystack join + per-word AND + ranking: the query splits
  // into terms (≥2 chars — Arabic single-letter stopwords would match
  // everything); every term must appear in the haystack (question alone →
  // rank 2; q+a+syn joined → rank 1). syn terms are searchable metadata,
  // never rendered. Array.prototype.sort is stable, so same-score hits keep
  // corpus order.
  const terms = q.split(/\s+/).filter((t) => t.length >= 2);
  const searching = q.length > 0 && terms.length > 0;
  const hitAll = (hay: string, ts: string[]) => ts.every((t) => hay.includes(t));
  const score = (f: Faq): number => {
    if (hitAll(f.q.toLowerCase(), terms)) return 2;
    if (hitAll(`${f.q} ${f.a} ${f.syn ?? ""}`.toLowerCase(), terms)) return 1;
    return 0;
  };
  const hits: { cat: Cat; faq: Faq }[] = searching
    ? categories
        .flatMap((cat) => cat.faqs.map((faq) => ({ cat, faq, s: score(faq) })))
        .filter((h) => h.s > 0)
        .sort((a, b) => b.s - a.s)
        .map(({ cat, faq }) => ({ cat, faq }))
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
      <PageHeader title={c.title} subtitle={c.sub} />

      {/* 1 — Search first: filters every answer as you type (kit InputGroup,
          default geometry — no per-view h-11/rounded-xl override). */}
      <InputGroup className="mt-5">
        <InputGroupAddon align="inline-start">
          <Search aria-hidden />
        </InputGroupAddon>
        <InputGroupInput
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={c.searchPh}
          aria-label={c.searchLabel}
        />
        {query ? (
          <InputGroupAddon align="inline-end">
            <InputGroupButton
              size="icon-xs"
              onClick={() => setQuery("")}
              aria-label={c.clear}
            >
              <X aria-hidden />
            </InputGroupButton>
          </InputGroupAddon>
        ) : null}
      </InputGroup>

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

      {/* 2 — Categorized FAQs; while searching, a flat relevance list replaces
          the sections, with the category as an overline above each hit. */}
      {searching ? (
        <section className="mt-6" aria-live="polite">
          {hits.length > 0 ? (
            <Accordion type="single" collapsible className="divide-y rounded-xl border bg-card">
              {hits.map(({ cat, faq }, i) => (
                <AccordionItem key={i} value={`hit-${i}`} className="border-b-0">
                  <p className="px-4 pt-3 text-3xs uppercase tracking-wide text-muted-foreground rtl:tracking-normal">
                    {cat.title}
                  </p>
                  <AccordionTrigger className="px-4 pb-3.5 pt-1.5 text-start text-sm font-semibold hover:no-underline">
                    {faq.q}
                  </AccordionTrigger>
                  <AccordionContent className="px-4 text-sm leading-relaxed text-muted-foreground">
                    {highlight(faq.a, q)}
                  </AccordionContent>
                </AccordionItem>
              ))}
            </Accordion>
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
        <div className="mt-6 flex flex-col gap-6">
          {categories.map((cat) => (
            <section key={cat.id} aria-label={cat.title}>
              <div className="mb-2 flex items-center gap-2 px-1">
                <cat.icon className="size-4 text-primary" aria-hidden />
                <h2 className="text-sm font-semibold">{cat.title}</h2>
                <span className="text-2xs tabular-nums text-muted-foreground">{cat.faqs.length}</span>
              </div>
              {/* ONE Accordion per category (was one per FAQ) — only one
                  question open per group, like every docs site. */}
              <Accordion type="single" collapsible className="divide-y rounded-xl border bg-card">
                {cat.faqs.map((f, i) => (
                  <AccordionItem key={i} value={`${cat.id}-${i}`} className="border-b-0">
                    <AccordionTrigger className="px-4 py-3.5 text-start text-sm font-semibold hover:no-underline">
                      {f.q}
                    </AccordionTrigger>
                    <AccordionContent className="px-4 text-sm leading-relaxed text-muted-foreground">
                      {f.a}
                    </AccordionContent>
                  </AccordionItem>
                ))}
              </Accordion>
            </section>
          ))}
        </div>
      )}

      {/* 4 — Human escalation, always reachable at the end of the page. */}
      <section className={cn("mt-6 flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl border bg-primary/5 p-4 sm:p-6")}>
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
