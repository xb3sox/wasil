"use client";
import * as React from "react";
import {
  Bot, CreditCard, LifeBuoy, Plug, Rocket, Search, SearchX, ShieldCheck, Users, X,
} from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { useApp } from "@/lib/store";
import { Button } from "@/components/ui/button";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { EmptyState } from "@/components/shared/ui-bits";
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

const CATEGORIES: Record<"ar" | "en", Cat[]> = {
  ar: [
    {
      id: "start",
      icon: Rocket,
      title: "البدء والوكلاء",
      faqs: [
        {
          q: "كيف أنشئ أول وكيل ذكاء اصطناعي؟",
          a: "من لوحة التحكم: «الوكلاء» ← «إنشاء وكيل»، اتبع معالج الإعداد من 5 خطوات (الاسم، اللغة، التخصص، قواعد الرد، القنوات). بعد الحفظ اضغط «نشر» ليصبح جاهزًا للزوار.",
        },
        {
          q: "كيف أضيف معرفة للوكيل؟",
          a: "داخل صفحة الوكيل ← تبويب «المعرفة»: أضف نصًا مباشرًا، صفحة ويب (نقرأها تلقائيًا)، أسئلة وأجوبة، أو ارفع ملفًا (PDF / DOCX / TXT حتى 10 ميجابايت). تُفهرس المحتويات تلقائيًا وتُستخدم في الردود.",
        },
        {
          q: "الوكيل لا يعرف إجابة سؤال — ماذا يفعل؟",
          a: "الوكيل مصمم ليقول إنه لا يعلم ويعرض تحويل العميل لفريق بشري بدل اختلاق معلومات. أضف المعرفة الناقصة من تبويب «المعرفة» وسيُحدَّث فورًا.",
        },
      ],
    },
    {
      id: "channels",
      icon: Plug,
      title: "القنوات والتكامل",
      faqs: [
        {
          q: "كيف أثبّت الدردشة على موقعي؟",
          a: "القنوات ← «نسخ كود التضمين»، ثم الصق الكود قبل نهاية <body> في موقعك. يدعم التخصيص (اللون، رسالة الترحيب، اسم الوكيل) من إعدادات الوكيل.",
        },
        {
          q: "كيف أربط واتساب؟",
          a: "القنوات ← واتساب: أدخل معرّف رقم الهاتف ومعرّف WABA من حساب Meta Cloud API، ثم في Meta أضف رابط الويب هوك: https://نطاقك/api/webhooks/whatsapp ورمز التحقق الظاهر في صفحة القنوات.",
        },
      ],
    },
    {
      id: "team",
      icon: Users,
      title: "الفريق والصلاحيات",
      faqs: [
        {
          q: "ما صلاحيات كل دور في الفريق؟",
          a: "مالك المساحة: كل الإعدادات والفواتير والفريق. مدير المساحة: إدارة الفريق والوكلاء دون الفواتير. مدير الوكلاء: الوكلاء والمعرفة وصندوق الوارد والمحادثات. موظف الدعم: صندوق الوارد والمحادثات فقط. المشاهد: قراءة فقط. هذه الأدوار تخص المساحة فقط — إدارة منصة واصل صلاحية منفصلة لفريق واصل.",
        },
      ],
    },
    {
      id: "billing",
      icon: CreditCard,
      title: "الحساب والفواتير",
      faqs: [
        {
          q: "كيف يعمل الحساب التجريبي والترقية؟",
          a: "كل حساب جديد يبدأ بخطة تجريبية 14 يومًا. ترى العداد في أعلى اللوحة؛ عند الانتهاء فعّل خطة من صفحة «الاشتراك» (دفع آمن عبر Stripe). الحصة الشهرية للرسائل تظهر في عداد الشريط الجانبي.",
        },
      ],
    },
    {
      id: "security",
      icon: ShieldCheck,
      title: "الأمان والخصوصية",
      faqs: [
        {
          q: "بيانات عملائي آمنة؟ وهل يمكن حذفها؟",
          a: "نعم — كل بيانات مؤسستك معزولة تمامًا، وأسرار التكامل مشفّرة، ويمكن لصاحب الحساب تصدير كل البيانات أو حذفها نهائيًا من «الإعدادات ← البيانات». مدة الاحتفاظ قابلة للضبط (90/180/365 يومًا) وفق نظام حماية البيانات الشخصية.",
        },
      ],
    },
  ],
  en: [
    {
      id: "start",
      icon: Rocket,
      title: "Getting started & agents",
      faqs: [
        {
          q: "How do I create my first AI agent?",
          a: "Dashboard → Agents → Create agent. Follow the 5-step wizard (name, language, focus, reply rules, channels), then press Publish to make it live for visitors.",
        },
        {
          q: "How do I add knowledge to my agent?",
          a: "Agent page → Knowledge tab: add raw text, a web page URL (we fetch it), Q&A pairs, or upload a file (PDF / DOCX / TXT up to 10 MB). Content is chunked and indexed automatically for answering.",
        },
        {
          q: "My agent doesn't know an answer — what happens?",
          a: "It's designed to admit it doesn't know and offer a human handoff instead of inventing information. Add the missing content in the Knowledge tab and it takes effect immediately.",
        },
      ],
    },
    {
      id: "channels",
      icon: Plug,
      title: "Channels & integrations",
      faqs: [
        {
          q: "How do I embed the chat on my website?",
          a: "Channels → copy the embed snippet, then paste it before </body> on your site. Customize color, welcome message, and agent name in the agent's widget settings.",
        },
        {
          q: "How do I connect WhatsApp?",
          a: "Channels → WhatsApp: enter your Phone Number ID and WABA ID from Meta Cloud API, then in Meta set the webhook URL to https://your-domain/api/webhooks/whatsapp with the verify token shown in the Channels page.",
        },
      ],
    },
    {
      id: "team",
      icon: Users,
      title: "Team & roles",
      faqs: [
        {
          q: "What can each team role do?",
          a: "Workspace owner: everything, including billing and team management. Workspace admin: team and agent management, without billing. Agent Manager: agents, knowledge, inbox. Support Agent: inbox and conversations only. Viewer: read-only access. These roles apply to this workspace only — Wasil platform staff administration is separate.",
        },
      ],
    },
    {
      id: "billing",
      icon: CreditCard,
      title: "Account & billing",
      faqs: [
        {
          q: "How does the trial and upgrading work?",
          a: "Every new org starts with a 14-day trial — you'll see the countdown banner at the top. When it ends, pick a plan on the Billing page (secure Stripe checkout). The monthly message quota is shown in the sidebar meter.",
        },
      ],
    },
    {
      id: "security",
      icon: ShieldCheck,
      title: "Security & privacy",
      faqs: [
        {
          q: "Is my customers' data safe? Can I delete it?",
          a: "Yes — each organization's data is fully isolated, integration secrets are encrypted at rest, and the owner can export or permanently delete all data under Settings → Data. Retention is configurable (90/180/365 days) in line with PDPL.",
        },
      ],
    },
  ],
} as const;

const COPY = {
  ar: {
    title: "مركز المساعدة",
    sub: "ابحث عن إجابتك، أو تصفّح الأسئلة حسب الموضوع.",
    searchPh: "ابحث في الأسئلة الشائعة…",
    searchLabel: "البحث في مركز المساعدة",
    clear: "مسح البحث",
    quick: "إجراءات سريعة",
    qaAgents: "إدارة الوكلاء",
    qaAgentsSub: "أنشئ وكيلًا أو عدّل معرفته",
    qaChannels: "ربط القنوات",
    qaChannelsSub: "ويدجت الموقع وواتساب",
    qaBilling: "الاشتراك والفواتير",
    qaBillingSub: "الخطط والحصة الشهرية",
    noResults: "لا توجد نتائج مطابقة لبحثك",
    noResultsSub: "جرّب كلمات أخرى، أو راسل فريق الدعم وسنساعدك مباشرة.",
    contact: "لم تجد ما تبحث عنه؟",
    contactSub: "فريق واصل يجيبك على بريدك خلال يوم عمل.",
    contactBtn: "مراسلة الدعم",
  },
  en: {
    title: "Help Center",
    sub: "Search for an answer, or browse by topic.",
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
    noResultsSub: "Try different keywords, or contact support and we'll help directly.",
    contact: "Didn't find what you need?",
    contactSub: "The Wasil team replies within one business day.",
    contactBtn: "Contact support",
  },
} as const;

export function HelpView() {
  const { lang } = useI18n();
  const c = COPY[lang];
  const navigate = useApp((s) => s.navigate);
  const [query, setQuery] = React.useState("");
  const q = query.trim().toLowerCase();

  const categories = CATEGORIES[lang];
  const searching = q.length > 0;
  const hits: { cat: Cat; faq: Faq }[] = searching
    ? categories.flatMap((cat) => cat.faqs.filter((f) => f.q.toLowerCase().includes(q) || f.a.toLowerCase().includes(q)).map((faq) => ({ cat, faq })))
    : [];

  const quick = [
    { icon: Bot, label: c.qaAgents, sub: c.qaAgentsSub, view: "agents" as const },
    { icon: Plug, label: c.qaChannels, sub: c.qaChannelsSub, view: "channels" as const },
    { icon: CreditCard, label: c.qaBilling, sub: c.qaBillingSub, view: "billing" as const },
  ];

  return (
    <div className="mx-auto max-w-3xl">
      {/* PageHeader-consistent scale (text-xl → sm:text-2xl), like every view. */}
      <h1 className="text-xl font-bold tracking-tight rtl:tracking-normal sm:text-2xl">{c.title}</h1>
      <p className="mt-1 text-sm text-muted-foreground">{c.sub}</p>

      {/* 1 — Search first: filters every answer as you type. */}
      <div className="relative mt-5">
        <Search className="pointer-events-none absolute start-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={c.searchPh}
          aria-label={c.searchLabel}
          className="h-11 w-full rounded-xl border bg-card ps-10 pe-10 text-sm outline-none transition-colors placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50"
        />
        {searching && (
          <button
            type="button"
            onClick={() => setQuery("")}
            aria-label={c.clear}
            className="absolute end-2 top-1/2 flex size-8 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          >
            <X className="size-4" aria-hidden />
          </button>
        )}
      </div>

      {/* 3 — Contextual quick actions: help that acts, not just explains. */}
      {!searching && (
        <section aria-label={c.quick} className="mt-5">
          <div className="grid gap-3 sm:grid-cols-3">
            {quick.map((a) => (
              <button
                key={a.view}
                type="button"
                onClick={() => navigate(a.view)}
                className="group flex items-start gap-3 rounded-xl border bg-card p-4 text-start transition-colors hover:border-ring/40 hover:bg-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
              >
                <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  <a.icon className="size-4.5" aria-hidden />
                </span>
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
        <div className="mt-6 space-y-5">
          {categories.map((cat) => (
            <section key={cat.id} aria-label={cat.title}>
              <div className="mb-2 flex items-center gap-2 px-1">
                <cat.icon className="size-4 text-primary" aria-hidden />
                <h2 className="text-sm font-semibold">{cat.title}</h2>
                <span className="text-[11px] tabular-nums text-muted-foreground">{cat.faqs.length}</span>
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
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
          <LifeBuoy className="size-5" aria-hidden />
        </span>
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
