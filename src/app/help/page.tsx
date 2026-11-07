import Link from "next/link";
import { cookies } from "next/headers";
import { Sparkles } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";

/**
 * In-app help center (server-rendered, bilingual via the wasil_lang cookie —
 * same pattern as the legal pages; route pages live outside the I18nProvider).
 * Native <details>/<summary> accordions: keyboard-accessible and JS-free.
 */
const COPY = {
  ar: {
    title: "مركز المساعدة",
    sub: "أجوبة سريعة عن أكثر الأسئلة شيوعًا حول واصل AI.",
    cta: "العودة للرئيسية",
    contact: "لم تجد ما تبحث عنه؟ راسلنا:",
    faq: [
      {
        q: "كيف أنشئ أول وكيل ذكاء اصطناعي؟",
        a: "لوحة التحكم ← «الوكلاء» ← «إنشاء وكيل». أكمل 5 خطوات (الاسم، اللغة، التخصص، قواعد الرد، القنوات) ثم اضغط «نشر».",
      },
      {
        q: "كيف أضيف معرفة للوكيل؟",
        a: "صفحة الوكيل ← تبويب «المعرفة»: نص مباشر، صفحة ويب، أسئلة وأجوبة، أو ملف (PDF / DOCX / TXT حتى 10 ميجابايت). تُفهرس المحتويات تلقائيًا للردود.",
      },
      {
        q: "كيف أضيف المحادثة إلى موقعي؟",
        a: "القنوات ← «نسخ كود التضمين»، ثم الصق الكود قبل نهاية <body>. خصّص اللون ورسالة الترحيب واسم الوكيل من إعدادات الوكيل.",
      },
      {
        q: "كيف أربط واتساب؟",
        a: "القنوات ← واتساب: أدخل معرّف الهاتف ومعرّف WABA من Meta Cloud API. في Meta أضف رابط الويب هوك https://نطاقك/api/webhooks/whatsapp ورمز التحقق الظاهر في صفحة القنوات.",
      },
      {
        // F-11: owner/admin separated — org roles never called "أدمن";
        // platform staff administration is a separate Wasil-team scope.
        q: "ما صلاحيات كل دور في الفريق؟",
        a: "مالك المساحة: كل الإعدادات والفواتير والفريق • مدير المساحة: الفريق والوكلاء دون الفواتير • مدير الوكلاء: الوكلاء والمعرفة وصندوق الوارد • موظف الدعم: صندوق الوارد والمحادثات فقط • المشاهد: قراءة فقط. هذه الأدوار تخص المساحة فقط — إدارة منصة واصل صلاحية منفصلة لفريق واصل.",
      },
      {
        q: "كيف يعمل الحساب التجريبي والترقية؟",
        a: "كل حساب جديد يبدأ بتجربة 14 يومًا. عند الانتهاء فعّل الاشتراك من «الفواتير» (دفع آمن عبر Stripe). حصة الرسائل الشهرية تظهر في الشريط الجانبي.",
      },
      {
        q: "بيانات عملائي آمنة؟ وهل يمكن حذفها؟",
        a: "نعم — بيانات مؤسستك معزولة تمامًا وأسرار التكامل مشفّرة. يصدر صاحب الحساب كل البيانات أو يحذفها نهائيًا من «الإعدادات ← البيانات». مدة الاحتفاظ قابلة للضبط (90/180/365 يومًا) وفق نظام حماية البيانات الشخصية.",
      },
      {
        q: "ماذا لو لم يعرف الوكيل الإجابة؟",
        a: "يقول إنه لا يعرف ويعرض تحويل العميل لفريق بشري بدل اختلاق معلومات. أضف المعرفة الناقصة من تبويب «المعرفة» وستُطبّق فورًا.",
      },
    ],
  },
  en: {
    title: "Help Center",
    sub: "Quick answers to the most common questions about Wasil AI.", // F-12: brand typo
    cta: "Back to home",
    contact: "Didn't find what you need? Email us:",
    faq: [
      {
        q: "How do I create my first AI agent?",
        a: "Dashboard → Agents → Create agent. Complete the 5-step wizard (name, language, focus, reply rules, channels), then press Publish.",
      },
      {
        q: "How do I add knowledge to my agent?",
        a: "Agent page → Knowledge tab: raw text, a web page URL, Q&A pairs, or a file (PDF / DOCX / TXT up to 10 MB). Content is indexed automatically.",
      },
      {
        q: "How do I embed the chat on my website?",
        a: "Channels → copy the embed snippet and paste it before </body>. Customize color, welcome message, and agent name in the agent settings.",
      },
      {
        q: "How do I connect WhatsApp?",
        a: "Channels → WhatsApp: enter your Phone Number ID and WABA ID from Meta Cloud API. In Meta, set the webhook URL to https://your-domain/api/webhooks/whatsapp with the verify token from the Channels page.",
      },
      {
        // F-11: owner/admin separated; platform staff administration is a
        // separate Wasil-team scope, not a workspace role.
        q: "What can each team role do?",
        a: "Workspace owner: everything, including billing and team • Workspace admin: team and agents, without billing • Agent Manager: agents, knowledge, inbox • Support Agent: inbox and conversations only • Viewer: read-only. These roles apply to this workspace only — Wasil platform staff administration is separate.",
      },
      {
        q: "How does the trial and upgrading work?",
        a: "Every new org starts with a 14-day trial. When it ends, pick a plan on the Billing page (secure Stripe checkout). The monthly message quota shows in the sidebar meter.",
      },
      {
        q: "Is my customers' data safe? Can I delete it?",
        a: "Yes — your organization's data is fully isolated and integration secrets are encrypted. The owner can export or permanently delete all data under Settings → Data. Retention is configurable (90/180/365 days) per PDPL.",
      },
      {
        q: "My agent doesn't know an answer — what happens?",
        a: "It says it doesn't know and offers a human handoff instead of inventing answers. Add the missing content in the Knowledge tab — it applies immediately.",
      },
    ],
  },
} as const;

export default async function HelpPage() {
  const saved = (await cookies()).get("wasil_lang")?.value;
  const lang: "ar" | "en" = saved === "en" ? "en" : "ar";
  const c = COPY[lang];
  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-10 sm:py-14">
      {/* Same brand chip as the app shell — identical mark inside/outside. */}
      <Link href="/" className="mb-8 inline-flex items-center gap-2.5 self-start text-sm font-semibold text-muted-foreground transition-colors hover:text-foreground">
        <span className="flex size-9 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm">
          <Sparkles className="size-4.5" aria-hidden />
        </span>
        {/* F-12: brand follows the UI language */}
        {lang === "en" ? "Wasil AI" : "واصل AI"}
      </Link>
      <h1 className="text-2xl font-bold tracking-tight rtl:tracking-normal">{c.title}</h1>
      <p className="mt-2 text-sm text-muted-foreground">{c.sub}</p>
      <div className="mt-6 divide-y rounded-xl border bg-card">
        {c.faq.map((f, i) => (
          <details key={i} className="group px-4 py-3 open:bg-muted/30">
            <summary className="cursor-pointer list-none text-sm font-semibold marker:hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 rounded-sm">
              <span aria-hidden className="me-2 inline-block text-muted-foreground transition-transform group-open:rotate-90">
                ›
              </span>
              {f.q}
            </summary>
            <p className="mt-2 ps-6 text-sm leading-relaxed text-muted-foreground">{f.a}</p>
          </details>
        ))}
      </div>
      {/* F-18: dir=auto — the AR sentence must read RTL even with a trailing LTR email.
          The address is a real mailto link — plain text was unusable for screen readers. */}
      <p className="mt-6 text-sm text-muted-foreground" dir="auto">
        {c.contact}{" "}
        <a
          href="mailto:support@wasil.ai"
          dir="ltr"
          className="inline-block min-h-11 items-center font-medium text-primary underline-offset-4 hover:underline sm:min-h-0"
        >
          support@wasil.ai
        </a>
      </p>
      <Link href="/" className={buttonVariants({ variant: "outline", className: "mt-6 min-h-11" })}>
        {c.cta}
      </Link>
    </main>
  );
}
