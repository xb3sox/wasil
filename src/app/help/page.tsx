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
    cta: "العودة للوحة التحكم",
    contact: "لم تجد ما تبحث عنه؟ راسلنا على support@wasil.ai",
    faq: [
      {
        q: "كيف أنشئ أول وكيل ذكاء اصطناعي؟",
        a: "من لوحة التحكم: «الوكلاء» ← «إنشاء وكيل»، اتبع معالج الإعداد من 5 خطوات (الاسم، اللغة، التخصص، قواعد الرد، القنوات). بعد الحفظ اضغط «نشر» ليصبح جاهزًا للزوار.",
      },
      {
        q: "كيف أضيف معرفة للوكيل؟",
        a: "داخل صفحة الوكيل ← تبويب «المعرفة»: أضف نصًا مباشرًا، صفحة ويب (نقرأها تلقائيًا)، أسئلة وأجوبة، أو ارفع ملفًا (PDF / DOCX / TXT حتى 10 ميجابايت). تُفهرس المحتويات تلقائيًا وتُستخدم في الردود.",
      },
      {
        q: "كيف أثبّت الدردشة على موقعي؟",
        a: "القنوات ← «نسخ كود التضمين»، ثم الصق الكود قبل نهاية <body> في موقعك. يدعم التخصيص (اللون، رسالة الترحيب، اسم الوكيل) من إعدادات الوكيل.",
      },
      {
        q: "كيف أربط واتساب؟",
        a: "القنوات ← واتساب: أدخل معرّف رقم الهاتف ومعرّف WABA من حساب Meta Cloud API، ثم في Meta أضف رابط الويب هوك: https://نطاقك/api/webhooks/whatsapp ورمز التحقق الظاهر في صفحة القنوات.",
      },
      {
        // F-11: owner/admin separated — org roles never called "أدمن";
        // platform staff administration is a separate Wasil-team scope.
        q: "ما صلاحيات كل دور في الفريق؟",
        a: "مالك المساحة: كل الإعدادات والفواتير والفريق. مدير المساحة: إدارة الفريق والوكلاء دون الفواتير. مدير الوكلاء: الوكلاء والمعرفة وصندوق الوارد والمحادثات. موظف الدعم: صندوق الوارد والمحادثات فقط. المشاهد: قراءة فقط. هذه الأدوار تخص المساحة فقط — إدارة منصة واصل صلاحية منفصلة لفريق واصل.",
      },
      {
        q: "كيف يعمل الحساب التجريبي والترقية؟",
        a: "كل حساب جديد يبدأ بخطة تجريبية 14 يومًا. ترى العداد في أعلى اللوحة؛ عند الانتهاء فعّل خطة من صفحة «الفواتير» (دفع آمن عبر Stripe). الحصة الشهرية للرسائل تظهر في عداد الشريط الجانبي.",
      },
      {
        q: "بيانات عملائي آمنة؟ وهل يمكن حذفها؟",
        a: "نعم — كل بيانات مؤسستك معزولة تمامًا، وأسرار التكامل مشفّرة، ويمكن لصاحب الحساب تصدير كل البيانات أو حذفها نهائيًا من «الإعدادات ← البيانات». مدة الاحتفاظ قابلة للضبط (90/180/365 يومًا) وفق نظام حماية البيانات الشخصية.",
      },
      {
        q: "الوكيل لا يعرف إجابة سؤال — ماذا يفعل؟",
        a: "الوكيل مصمم ليقول إنه لا يعلم ويعرض تحويل العميل لفريق بشري بدل اختلاق معلومات. أضف المعرفة الناقصة من تبويب «المعرفة» وسيُحدث فورًا.",
      },
    ],
  },
  en: {
    title: "Help Center",
    sub: "Quick answers to the most common questions about Wasil AI.", // F-12: brand typo
    cta: "Back to dashboard",
    contact: "Didn't find what you need? Email us at support@wasil.ai",
    faq: [
      {
        q: "How do I create my first AI agent?",
        a: "Dashboard → Agents → Create agent. Follow the 5-step wizard (name, language, focus, reply rules, channels), then press Publish to make it live for visitors.",
      },
      {
        q: "How do I add knowledge to my agent?",
        a: "Agent page → Knowledge tab: add raw text, a web page URL (we fetch it), Q&A pairs, or upload a file (PDF / DOCX / TXT up to 10 MB). Content is chunked and indexed automatically for answering.",
      },
      {
        q: "How do I embed the chat on my website?",
        a: "Channels → copy the embed snippet, then paste it before </body> on your site. Customize color, welcome message, and agent name in the agent's widget settings.",
      },
      {
        q: "How do I connect WhatsApp?",
        a: "Channels → WhatsApp: enter your Phone Number ID and WABA ID from Meta Cloud API, then in Meta set the webhook URL to https://your-domain/api/webhooks/whatsapp with the verify token shown in the Channels page.",
      },
      {
        // F-11: owner/admin separated; platform staff administration is a
        // separate Wasil-team scope, not a workspace role.
        q: "What can each team role do?",
        a: "Workspace owner: everything, including billing and team management. Workspace admin: team and agent management, without billing. Agent Manager: agents, knowledge, inbox. Support Agent: inbox and conversations only. Viewer: read-only access. These roles apply to this workspace only — Wasil platform staff administration is separate.",
      },
      {
        q: "How does the trial and upgrading work?",
        a: "Every new org starts with a 14-day trial — you'll see the countdown banner at the top. When it ends, pick a plan on the Billing page (secure Stripe checkout). The monthly message quota is shown in the sidebar meter.",
      },
      {
        q: "Is my customers' data safe? Can I delete it?",
        a: "Yes — each organization's data is fully isolated, integration secrets are encrypted at rest, and the owner can export or permanently delete all data under Settings → Data. Retention is configurable (90/180/365 days) in line with PDPL.",
      },
      {
        q: "My agent doesn't know an answer — what happens?",
        a: "It's designed to admit it doesn't know and offer a human handoff instead of inventing information. Add the missing content in the Knowledge tab and it takes effect immediately.",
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
      {/* F-18: dir=auto — the AR sentence must read RTL even with a trailing LTR email */}
      <p className="mt-6 text-sm text-muted-foreground" dir="auto">
        {c.contact}
      </p>
      <Link href="/" className={buttonVariants({ variant: "outline", className: "mt-6 min-h-11" })}>
        {c.cta}
      </Link>
    </main>
  );
}
