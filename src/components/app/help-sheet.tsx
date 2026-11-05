"use client";
import { LifeBuoy, Sparkles } from "lucide-react";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { useI18n } from "@/lib/i18n";

/**
 * In-app Help Center — opens as a sheet inside the product shell instead of
 * navigating to a standalone page. Same brand chip as the sidebar (Sparkles
 * on the primary surface), same fonts/theme, so it reads as part of Wasil.
 * FAQ copy mirrors /help (kept in sync — the standalone route stays for
 * direct links, e.g. the marketing footer).
 */
const FAQ = {
  ar: [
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
  en: [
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
} as const;

export function HelpSheet({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const { lang, t } = useI18n();
  const c = {
    ar: {
      title: "مركز المساعدة",
      sub: "أجوبة سريعة عن أكثر الأسئلة شيوعًا حول واصل AI.",
      contact: "لم تجد ما تبحث عنه؟",
      email: "راسلنا على support@wasil.ai",
    },
    en: {
      title: "Help Center",
      sub: "Quick answers to the most common questions about Wasil AI.",
      contact: "Didn't find what you need?",
      email: "Email us at support@wasil.ai",
    },
  }[lang];

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side={lang === "ar" ? "left" : "right"}
        className="flex w-full flex-col gap-0 p-0 sm:max-w-md"
      >
        <SheetHeader className="gap-3 border-b p-4 text-start sm:p-4">
          {/* Same brand chip as the sidebar — the product's own mark. */}
          <div className="flex items-center gap-2.5">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm">
              <Sparkles className="size-4.5" aria-hidden />
            </span>
            <span className="text-sm font-bold">{t("brand")}</span>
          </div>
          <SheetTitle className="text-lg">{c.title}</SheetTitle>
          <SheetDescription className="text-sm">{c.sub}</SheetDescription>
        </SheetHeader>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-2">
          <Accordion type="single" collapsible className="w-full">
            {FAQ[lang].map((f, i) => (
              <AccordionItem key={i} value={`faq-${i}`}>
                <AccordionTrigger className="py-3.5 text-start text-sm font-semibold hover:no-underline">
                  {f.q}
                </AccordionTrigger>
                <AccordionContent className="text-sm leading-relaxed text-muted-foreground">
                  {f.a}
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </div>
        {/* dir=auto — the AR sentence reads RTL even with a trailing LTR email. */}
        <div className="border-t p-4 text-sm text-muted-foreground" dir="auto">
          <LifeBuoy className="me-1.5 inline-block size-4 align-[-3px]" aria-hidden />
          {c.contact}{" "}
          <a
            href="mailto:support@wasil.ai"
            className="font-medium text-foreground underline-offset-4 hover:underline"
            dir="ltr"
          >
            support@wasil.ai
          </a>
        </div>
      </SheetContent>
    </Sheet>
  );
}
