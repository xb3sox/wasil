import "server-only";
import { db } from "@/lib/db";
import { Prisma } from "@prisma/client";
import { hashPassword } from "./auth";
import { buildEmbedding, hashContent, invalidateRagCache } from "./rag";
import { AUDIT_ACTIONS } from "./audit";
import { getEntitlements } from "./usage";
import { HttpError } from "./http";
import { API_ERROR_CODES, type AgentActions } from "@/lib/types";
import { WIDGET_DEFAULT_COLOR } from "@/lib/widget-brand";

/**
 * Demo dataset — realistic Saudi business content for instant product evaluation.
 * Idempotent: safe to call repeatedly.
 */

export const DEMO_EMAIL = "demo@wasil.ai";
const DEMO_SLUG = "riyadh-perfumes-demo";
export const PUBLIC_DEMO_AGENT_ID = "public-demo";

const SHIPPING_FAQ = `سياسة الشحن والتوصيل — متجر الرياض للعطور
الشحن داخل الرياض: 20 ريالًا، والتوصيل خلال 24 ساعة داخل المدينة.
الشحن لباقي مدن المملكة ودول الخليج: 30 ريالًا، والتوصيل من يومين إلى ثلاثة أيام عمل.
الشحن الدولي: من 60 ريالًا، والتوصيل من 5 إلى 10 أيام عمل مع رقم تتبع.
الشحن مجاني للطلبات التي تتجاوز 300 ريال داخل المملكة ودول الخليج.
نخدم عبر شركاء شحن معتمدين، ويصل رقم التتبع برسالة نصية بعد تأكيد الطلب.`;

const RETURNS_FAQ = `سياسة الإرجاع والاستبدال
يمكن إرجاع المنتجات خلال 7 أيام من الاستلام بشرط أن تكون بحالتها الأصلية وغير مفتوحة.
العطور المخصصة أو المقسمة حسب الطلب غير قابلة للإرجاع.
يتم استرداد المبلغ بنفس وسيلة الدفع خلال 5 إلى 10 أيام عمل من استلام الإرجاع.
الاستبدال متاح مرة واحدة لكل طلب، وتُغطى تكلفة الشحن عند وجود عيب في المنتج.`;

const PAYMENT_FAQ = `طرق الدفع
نقبل مدى، وفيزا، وماستركارد، وApple Pay، والدفع عند الاستلام داخل الرياض فقط برسوم 15 ريالًا.
الفواتير الضريبية تُصدر إلكترونيًا وتصلك على البريد مع ضريبة القيمة المضافة 15%.`;

const STORE_ABOUT = `متجر الرياض للعطور: متجر سعودي متخصص في العطور الشرقية والفرنسية الأصلية.
فروعنا: العليا (الرياض) وجدة. الدوام: السبت إلى الخميس 10 صباحًا - 11 مساءً، الجمعة من 4 عصرًا.
أشهر منتجاتنا: عود الملوك (450 ريال)، مسك الطهارة الأبيض (120 ريال)، عطر دُهن العود الكمبودي (890 ريال)، طقم الهدايا الفاخر (350 ريال).
خدمة تغليف الهدايا متاحة بـ 25 ريالًا، وخدمة نقش الاسم على العلب مجانًا للطلبات فوق 500 ريال.
برنامج ولاء العملاء: نقطة لكل ريال، و1000 نقطة = قسيمة بـ 50 ريال.`;

const SERVICES_DOC = `خدمات وورش متجر الرياض للعطور
استشارة عطور مخصصة (30 دقيقة، مجانًا في المتجر): جلسة مع خبير عطور لاختيار العطر المناسب لشخصيتك أو لهدية.
ورشة صناعة العطور (ساعتان، 250 ريال للفرد): تعلم أساسيات المزج واصنع عطرك الخاص، تُقام كل خميس وجمعة.
قياس عطري خاص (خارج المتجر بترتيب مسبق).
خدمة العطور المؤسسية: روائح مخصصة للفنادق والمكاتب والفنادر — بالتواصل مع فريق المبيعات.
المواعيد تُؤكد من فريق الخدمة بعد استلام الطلب، وتحتاج تأكيدًا قبل 24 ساعة من الموعد.`;

const FAQS: [string, string][] = [
  ["متى يوصل طلبي؟", "الطلبات داخل الرياض تصل خلال 24 ساعة، وباقي مدن المملكة ودول الخليج من يومين إلى ثلاثة أيام عمل، والشحن الدولي من 5 إلى 10 أيام عمل. يصلك رقم التتبع برسالة نصية بعد تأكيد الطلب."],
  ["هل الشحن مجاني؟", "نعم، الشحن مجاني للطلبات فوق 300 ريال داخل المملكة ودول الخليج. أما أقل من ذلك فرسوم الشحن 20 ريالًا داخل الرياض و30 ريالًا لباقي المدن، والشحن الدولي يبدأ من 60 ريالًا."],
  ["أبي أستبدل عطر ماذا أفعل؟", "الاستبدال متاح خلال 7 أيام من الاستلام بشرط أن يكون المنتج بحالته الأصلية وغير مفتوح. تواصل معنا وسنرتب عملية الاستبدال."],
];

/* ISSUE-127 C2 — canned responses for the demo org's inbox: AR-first replies
 * the owner reuses while human-handling a conversation (سالم support + ريم
 * booking personas). Grounded in the seeded knowledge above so the demo
 * story stays honest. */
const DEMO_CANNED: [title: string, body: string][] = [
  ["شحن داخل الرياض", "الشحن داخل الرياض 20 ريالًا والتوصيل خلال 24 ساعة، ومجاني للطلبات فوق 300 ريال. يصلك رقم التتبع برسالة نصية بعد تأكيد الطلب."],
  ["شحن لباقي المملكة والخليج", "الشحن لباقي مدن المملكة ودول الخليج 30 ريالًا ويصل خلال يومين إلى ثلاثة أيام عمل، ومجاني للطلبات فوق 300 ريال."],
  ["سياسة الإرجاع والاستبدال", "يمكن إرجاع أو استبدال المنتج خلال 7 أيام من الاستلام بشرط أن يكون بحالته الأصلية وغير مفتوح، ويُسترد المبلغ بنفس وسيلة الدفع خلال 5 إلى 10 أيام عمل."],
  ["تأكيد استلام طلب موعد", "تم استلام طلب الموعد بنجاح ✅ سيتواصل معك فريقنا لتأكيده نهائيًا خلال ساعات العمل، وإذا احتجت تعديل الموعد أخبرنا."],
  ["شكر وختام المحادثة", "شكرًا لتواصلك مع متجر الرياض للعطور 🌟 سعدنا بخدمتك! ولا تنسَ الاستفادة من برنامج الولاء — نقطة لكل ريال و1000 نقطة = قسيمة بـ 50 ريال."],
];

async function seedChunks(
  client: Prisma.TransactionClient | typeof db,
  sourceId: string,
  orgId: string,
  agentId: string | null,
  text: string,
) {
  const parts = text.split("\n\n").flatMap((p) => (p.trim().length > 600 ? [p.slice(0, 600), p.slice(600)] : [p]));
  let idx = 0;
  for (const content of parts) {
    if (content.trim().length < 20) continue;
    const { vector, terms } = buildEmbedding(content);
    await client.knowledgeChunk.create({
      data: { sourceId, orgId, agentId, idx, content: content.trim(), embedding: JSON.stringify(vector), terms, hash: hashContent(content) },
    });
    idx++;
  }
}

/**
 * Idempotent entry point — concurrent calls (multiple demo logins) can race on
 * unique constraints; settle by re-querying instead of surfacing a 500.
 */
export async function ensureDemoData(): Promise<{ orgId: string; userId: string }> {
  try {
    return await seedDemoData();
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      const org = await db.organization.findUnique({ where: { slug: DEMO_SLUG } });
      const user = await db.user.findUnique({ where: { email: DEMO_EMAIL } });
      if (org && user) return { orgId: org.id, userId: user.id };
    }
    throw err;
  }
}

/**
 * Agent lookup for the public widget routes with demo self-heal (ISSUE-086):
 * on a database that was never seeded (fresh sandbox env, first production
 * boot — neither serve-production.sh nor the publish flow seeds), the landing
 * demo widget would otherwise answer a CORRECT embed code with the misleading
 * "invalid embed" boot error. Mirrors the demo-login self-heal
 * (auth/demo-login calls ensureDemoData): heal ONLY the known demo id, ONLY
 * when its agent row is missing entirely — an existing paused/draft demo
 * agent is an operator state, not a missing seed. Non-demo publicIds never
 * trigger seeding (no write side effect for arbitrary embed ids).
 */
export async function findAgentForWidget(publicId: string) {
  const found = await db.agent.findUnique({ where: { publicId } });
  if (found || publicId !== PUBLIC_DEMO_AGENT_ID) return found;
  await ensureDemoData();
  return db.agent.findUnique({ where: { publicId } });
}

async function seedStaffRoles(orgId: string): Promise<void> {
  // Additional seeded roles so every permission tier is demonstrable/testable:
  // admin / agent-manager / viewer share the demo workspace.
  const admin = await db.user.upsert({
    // F-11 (audit): the demo persona was renamed admin@wasil.ai →
    // workspace-admin@wasil.ai so the mailbox itself no longer suggests
    // Wasil platform staff (it is a WORKSPACE admin, not Wasil staff).
    where: { email: "workspace-admin@wasil.ai" },
    create: { email: "workspace-admin@wasil.ai", name: "سعيد الدوسري", passwordHash: await hashPassword("demo1234") },
    // F-03 (audit): upserts no longer force-reset passwords — a rotated demo
    // credential must survive re-seeding instead of silently reverting to the
    // well-known demo1234 on every seed run.
    update: {},
  });
  // Legacy cleanup for sandboxes seeded before the F-11 rename: drop the old
  // persona row (memberships/sessions cascade) so the confusingly-named member
  // cannot linger in the demo tenant.
  await db.user.deleteMany({ where: { email: "admin@wasil.ai" } });
  const manager = await db.user.upsert({
    where: { email: "manager@wasil.ai" },
    create: { email: "manager@wasil.ai", name: "ريم العتيبي", passwordHash: await hashPassword("demo1234") },
    update: {},
  });
  const viewer = await db.user.upsert({
    where: { email: "viewer@wasil.ai" },
    create: { email: "viewer@wasil.ai", name: "خالد الشمري", passwordHash: await hashPassword("demo1234") },
    update: {},
  });
  await db.membership.upsert({
    where: { userId_orgId: { userId: admin.id, orgId } },
    create: { userId: admin.id, orgId, role: "ADMIN" },
    update: {},
  });
  await db.membership.upsert({
    where: { userId_orgId: { userId: manager.id, orgId } },
    create: { userId: manager.id, orgId, role: "AGENT_MANAGER" },
    update: {},
  });
  await db.membership.upsert({
    where: { userId_orgId: { userId: viewer.id, orgId } },
    create: { userId: viewer.id, orgId, role: "VIEWER" },
    update: {},
  });

  // Platform operator (Wasil staff) — NOT a member of any tenant org; manages
  // tenants via the platform console. Sandbox/demo-only bootstrap; real
  // deployments grant this flag out-of-band (DB bootstrap / support runbook).
  const staff = await db.user.upsert({
    where: { email: "platform@wasil.ai" },
    create: {
      email: "platform@wasil.ai",
      name: "فريق العمليات — واصل",
      passwordHash: await hashPassword("demo1234"),
      isPlatformAdmin: true,
      emailVerified: new Date(),
    },
    update: { isPlatformAdmin: true }, // flag convergence only — never reset the password (F-03)
  });
  // Internal HQ workspace so the app shell (which requires an active org)
  // boots normally for staff; the platform view itself is org-independent.
  const hq = await db.organization.upsert({
    where: { slug: "wasil-hq" },
    create: { name: "Wasil HQ — واصل", slug: "wasil-hq", plan: "ENTERPRISE" },
    update: {},
  });
  await db.membership.upsert({
    where: { userId_orgId: { userId: staff.id, orgId: hq.id } },
    create: { userId: staff.id, orgId: hq.id, role: "OWNER" },
    update: {},
  });
}

async function seedDemoData(): Promise<{ orgId: string; userId: string }> {
  let org = await db.organization.findUnique({ where: { slug: DEMO_SLUG } });
  let user = await db.user.findUnique({ where: { email: DEMO_EMAIL } });

  if (org && user) {
    // Final-audit fix: an org seeded before the isDemo flag existed (or whose
    // flag was lost) must still present as the demo workspace — the console's
    // demo-data labeling (org chip + analytics caption) keys off it.
    if (!org.isDemo) {
      try {
        await db.organization.update({ where: { id: org.id }, data: { isDemo: true } });
        org.isDemo = true;
      } catch {
        /* labeling degrades to the unlabeled state — never block demo login */
      }
    }
    // ensure membership + staff roles + public demo agent exist
    await db.membership.upsert({
      where: { userId_orgId: { userId: user.id, orgId: org.id } },
      create: { userId: user.id, orgId: org.id, role: "OWNER" },
      update: {},
    });
    await seedStaffRoles(org.id);
    await ensurePublicDemoAgent(org.id);
    await ensureDemoCannedResponses(org.id);
    return { orgId: org.id, userId: user.id };
  }

  if (!user) {
    user = await db.user.create({
      data: { email: DEMO_EMAIL, name: "عبدالله الراشد", passwordHash: await hashPassword("demo1234"), locale: "ar" },
    });
  }

  if (!org) {
    org = await db.organization.create({
      data: {
        name: "متجر الرياض للعطور",
        slug: DEMO_SLUG,
        industry: "ECOMMERCE",
        website: "https://riyadh-perfumes.example.sa",
        description: "متجر سعودي متخصص في العطور الشرقية والفرنسية الأصلية، فروع في الرياض وجدة.",
        plan: "GROWTH",
        planActivatedAt: new Date(Date.now() - 20 * 24 * 3600 * 1000),
        isDemo: true,
      },
    });
  }

  const staff = await db.user.upsert({
    where: { email: "noura@wasil.ai" },
    create: { email: "noura@wasil.ai", name: "نورة القحطاني", passwordHash: await hashPassword("demo1234") },
    update: {}, // F-03: no password force-reset on re-seed
  });
  await db.membership.upsert({
    where: { userId_orgId: { userId: user.id, orgId: org.id } },
    create: { userId: user.id, orgId: org.id, role: "OWNER" },
    update: {},
  });
  await db.membership.upsert({
    where: { userId_orgId: { userId: staff.id, orgId: org.id } },
    create: { userId: staff.id, orgId: org.id, role: "SUPPORT_AGENT" },
    update: {},
  });
  await seedStaffRoles(org.id);

  // ── Agents ──
  const agent1 = await db.agent.upsert({
    where: { publicId: PUBLIC_DEMO_AGENT_ID },
    create: {
      orgId: org.id,
      publicId: PUBLIC_DEMO_AGENT_ID,
      name: "سالم — مساعد المتجر",
      description: "يرد على استفسارات العملاء عن الشحن والإرجاع والمنتجات، ويجمع طلبات التواصل.",
      purpose: "SUPPORT",
      status: "ACTIVE",
      defaultLanguage: "ar",
      tone: "SAUDI",
      responseLength: "BALANCED",
      greeting: "حياك الله في متجر الرياض للعطور! كيف أقدر أخدمك اليوم؟",
      instructions:
        "أنت موظف خدمة عملاء متجر الرياض للعطور. تحدث بلغة سعودية دافئة ومهنية. عند السؤال عن الأسعار استخدم الأسعار الموجودة في المعرفة حرفيًا. إذا سأل العميل عن توفر منتج غير مذكور، اعتذر وأعرض تحويله لموظف. وجّه العميل لبرنامج الولاء عند إغلاق المحادثة بشكل إيجابي.",
      escalationRules: "حوّل للموظف عند: طلب العميل التحدث مع شخص، شكاوى طلبات مؤخرة أكثر من 3 أيام، طلبات الفاتورة الضريبية الرسمية.",
      temperature: 0.4,
      actions: JSON.stringify({ captureLead: true, appointmentBooking: false, escalateOnUnknown: true } satisfies AgentActions),
      widgetConfig: JSON.stringify({ color: WIDGET_DEFAULT_COLOR, position: "end", welcomeMessage: "حياك الله! اسأل عن أي عطر أو طلبك وأنا حاضر 🌟", displayName: "سالم" }),
      allowedOrigins: "[]",
      createdBy: user.id,
    },
    update: {},
  });

  const agent2 = await db.agent.create({
    data: {
      orgId: org.id,
      publicId: "riyadh-appointments",
      name: "ريم — حجز المواعيد",
      description: "يستقبل طلبات المواعيد للاستشارات وورش صناعة العطور.",
      purpose: "APPOINTMENTS",
      status: "ACTIVE",
      defaultLanguage: "ar",
      tone: "FRIENDLY",
      responseLength: "CONCISE",
      greeting: "أهلًا وسهلًا! تحب تحجز استشارة عطور أو ورشة صناعة عطر؟",
      instructions: "أنت مساعدة حجوزات متجر الرياض للعطور. استقبلي طلب الموعد (الخدمة والتاريخ والوقت المفضل) وأكدي للعميل أن الفريق سيأكد الموعد نهائيًا خلال ساعات العمل.",
      escalationRules: null,
      temperature: 0.4,
      actions: JSON.stringify({ captureLead: true, appointmentBooking: true, appointmentServices: ["استشارة عطور مخصصة", "ورشة صناعة العطور", "قياس عطري خاص"], escalateOnUnknown: true } satisfies AgentActions),
      widgetConfig: JSON.stringify({ color: "#059669", position: "end", welcomeMessage: "أهلًا! احجز استشارتك أو ورشتك من هنا 🌿", displayName: "ريم" }),
      allowedOrigins: "[]",
      createdBy: user.id,
    },
  });

  // ── Knowledge ──
  const k1 = await db.knowledgeSource.create({ data: { orgId: org.id, agentId: agent1.id, type: "TEXT", title: "نبذة عن المتجر والمنتجات", status: "PENDING" } });
  await seedChunks(db, k1.id, org.id, agent1.id, STORE_ABOUT);
  const k2 = await db.knowledgeSource.create({ data: { orgId: org.id, agentId: agent1.id, type: "TEXT", title: "سياسة الشحن والتوصيل", status: "PENDING" } });
  await seedChunks(db, k2.id, org.id, agent1.id, SHIPPING_FAQ);
  const k3 = await db.knowledgeSource.create({ data: { orgId: org.id, agentId: agent1.id, type: "TEXT", title: "سياسة الإرجاع والاستبدال", status: "PENDING" } });
  await seedChunks(db, k3.id, org.id, agent1.id, RETURNS_FAQ);
  const k4 = await db.knowledgeSource.create({ data: { orgId: org.id, agentId: agent1.id, type: "TEXT", title: "طرق الدفع والفواتير", status: "PENDING" } });
  await seedChunks(db, k4.id, org.id, agent1.id, PAYMENT_FAQ);
  for (const [q, a] of FAQS) {
    const ks = await db.knowledgeSource.create({ data: { orgId: org.id, agentId: agent1.id, type: "FAQ", title: q, status: "PENDING" } });
    await seedChunks(db, ks.id, org.id, agent1.id, `السؤال: ${q}\nالجواب: ${a}`);
  }
  const k5 = await db.knowledgeSource.create({ data: { orgId: org.id, agentId: agent2.id, type: "TEXT", title: "خدمات وورش المتجر", status: "PENDING" } });
  await seedChunks(db, k5.id, org.id, agent2.id, SERVICES_DOC);

  const readyAt = new Date(Date.now() - 25 * 24 * 3600 * 1000);
  await db.knowledgeSource.updateMany({ where: { orgId: org.id, status: "PENDING" }, data: { status: "READY", lastProcessedAt: readyAt, language: "ar" } });

  // ── Conversations & messages (spread over 30 days) ──
  interface ConvSpec {
    daysAgo: number;
    channel: "WIDGET" | "WHATSAPP_SIM";
    agentId: string;
    contactName: string | null;
    phone?: string;
    visitor: string | null;
    status: string;
    mode: "AI" | "HUMAN";
    assigned?: boolean;
    escalationReason?: string;
    // ISSUE-125: optional per-message meta override — gap-bearing AI rows
    // carry citations:[] (± escalationReason key) instead of the default
    // cited meta, mirroring exactly what chat-engine persists live.
    msgs: [sender: "VISITOR" | "AI" | "AGENT" | "SYSTEM" | "NOTE", text: string, meta?: string][];
  }

  const convSpecs: ConvSpec[] = [
    {
      daysAgo: 28, channel: "WIDGET", agentId: agent1.id, contactName: null, visitor: "v-8a41", status: "RESOLVED", mode: "AI",
      msgs: [
        ["SYSTEM", "بدأت محادثة جديدة من ويدجت الموقع"],
        ["VISITOR", "السلام عليكم، كم سعر عود الملوك؟"],
        ["AI", "وعليكم السلام وحياك الله! عود الملوك بسعر 450 ريال، ومتاح حاليًا في فرعي العليا وجدة. تحب أرسل لك تفاصيل البرنامج الترويجي عليه؟"],
        ["VISITOR", "لا يسلم، هذا اللي أدور عليه"],
        ["AI", "الحمدلله أنك لقيته! تذكر إن طلباتك فوق 300 ريال الشحن مجاني 🌟"],
      ],
    },
    {
      daysAgo: 22, channel: "WHATSAPP_SIM", agentId: agent1.id, contactName: "فهد المطيري", phone: "+966551234567", visitor: null, status: "RESOLVED", mode: "AI",
      msgs: [
        ["SYSTEM", "محادثة واتساب واردة"],
        ["VISITOR", "متى يوصل طلبي رقم 4821؟"],
        ["AI", "حياك الله فهد! طلبك 4821 تم شحنه ويوصل خلال يوم عمل داخل الرياض. رقم التتبع وصلك برسالة نصية، وإذا ما وصلك خبرني أساعدك."],
        ["VISITOR", "تسلم، وصل اليوم"],
        ["AI", "الحمدلله! نورتنا، وإي خدمة أنا موجود 🌹"],
      ],
    },
    {
      daysAgo: 14, channel: "WIDGET", agentId: agent1.id, contactName: "منال العتيبي", phone: "+966509876543", visitor: "v-c3f9", status: "HUMAN_HANDLING", mode: "HUMAN", assigned: true,
      escalationReason: "طلب العميل التحدث مع موظف بخصوص فاتورة ضريبية",
      msgs: [
        ["SYSTEM", "بدأت محادثة جديدة من ويدجت الموقع"],
        ["VISITOR", "أبي فاتورة ضريبية رسمية باسم شركتي"],
        ["AI", "أهلًا بمنال! الفواتير الضريبية الرسمية يتولها فريق خدمة العملاء مباشرة. حولت طلبك لزميلنا وسيتواصل معك حالًا."],
        ["SYSTEM", "تم تحويل المحادثة لموظف: طلب فاتورة ضريبية رسمية"],
        ["AGENT", "مساء الخير منال! أنا نورة من متجر الرياض للعطور. أرسلي لي الرقم الضريبي للشركة وأجهز لك الفاتورة خلال دقائق."],
        ["NOTE", "العميلة تحتاج الفاتورة باسم شركة نون للتجميل — تم التحقق من الرقم الضريبي."],
      ],
    },
    {
      daysAgo: 6, channel: "WHATSAPP_SIM", agentId: agent1.id, contactName: "سعود الدوسري", phone: "+966533222111", visitor: null, status: "ESCALATED", mode: "AI", escalationReason: "شكوى تأخر شحن أكثر من 3 أيام",
      msgs: [
        ["SYSTEM", "محادثة واتساب واردة"],
        ["VISITOR", "طلبتي وعدتوا 3 أيام وما وصل شي!"],
        ["AI", "الله يسلمك سعود، أعتذر منك بصراحة عن التأخير. تأخر أكثر من 3 أيام يحتاج متابعة مباشرة من فريق الشحن، حولت شكواك لمسؤول الطلبات وسيتصل بك خلال ساعة."],
        ["SYSTEM", "تم تحويل المحادثة لموظف: شكوى تأخر شحن أكثر من 3 أيام"],
      ],
    },
    {
      daysAgo: 4, channel: "WIDGET", agentId: agent2.id, contactName: null, visitor: "v-77b2", status: "AI_HANDLING", mode: "AI",
      msgs: [
        ["SYSTEM", "بدأت محادثة جديدة من ويدجت الموقع"],
        ["VISITOR", "أبي أحجز ورشة صناعة العطور الخميس الجاي"],
        ["AI", "أهلًا وسهلًا! ورشة صناعة العطور تُقام كل خميس وجمعة بسعر 250 ريال للفرد. أخبرني التاريخ المفضل والوقت المناسب لك وأسجل طلبك، وفريقنا يؤكد الحجز رسميًا."],
      ],
    },
    {
      daysAgo: 3, channel: "WIDGET", agentId: agent1.id, contactName: "لمى الشهري", phone: "+966566777888", visitor: "v-2d10", status: "AI_HANDLING", mode: "AI",
      msgs: [
        ["SYSTEM", "بدأت محادثة جديدة من ويدجت الموقع"],
        ["VISITOR", "عندكم عطور للهدايا؟ ميزيتي 400 ريال"],
        ["AI", "حياك الله لمى! عندنا طقم الهدايا الفاخر بـ 350 ريال ويشمل ثلاث عطرات مع تغليف هدايا أنيق، وترقيته لتغليف مميز بـ 25 ريال. أرسل لي رقمك إذا تحب يتواصل معك فريق المبيعات لترتيبها كهدية؟"],
        ["VISITOR", "خذي رقمي 0566777888"],
        ["AI", "تم! سجلنا بياناتك وفريق المبيعات بيتواصل معك اليوم لإتمام الهدية 🎁"],
      ],
    },
    {
      daysAgo: 2, channel: "WIDGET", agentId: agent1.id, contactName: null, visitor: "v-91ec", status: "WAITING", mode: "AI",
      msgs: [
        ["SYSTEM", "بدأت محادثة جديدة من ويدجت الموقع"],
        ["VISITOR", "هل عندكم توصيل للبحرين؟"],
        ["AI", "حياك! نوصل للبحرين وكل دول الخليج خلال 2-3 أيام عمل برسوم 30 ريالًا، والشحن الدولي يبدأ من 60 ريالًا. تحب أسجل طلبك ويصلك رقم التتبع؟"],
      ],
    },
    {
      daysAgo: 1, channel: "WHATSAPP_SIM", agentId: agent1.id, contactName: "تركي الحربي", phone: "+966544555666", visitor: null, status: "AI_HANDLING", mode: "AI",
      msgs: [
        ["SYSTEM", "محادثة واتساب واردة"],
        ["VISITOR", "الدفع عند الاستلام متاح لجدة؟"],
        ["AI", "حياك الله تركي! الدفع عند الاستلام متاح داخل الرياض فقط برسوم 15 ريال. لجدة نقبل مدى وفيزا وماستركارد وApple Pay، والشحن 30 ريال ويوصل خلال 2-3 أيام."],
      ],
    },
    // ISSUE-125 — knowledge-gap demo rows: questions the seeded KB cannot
    // answer (gift cards / commercial registration appear in NO seeded
    // source). The gift-card question repeats with orthographic variants
    // (hamza seat, ta-marbuta, trailing question mark) so the analytics gap
    // surface demonstrates normalization grouping — one merged row, count 3,
    // split 1 escalated + 2 ungrounded. Meta mirrors live chat-engine rows.
    {
      daysAgo: 9, channel: "WIDGET", agentId: agent1.id, contactName: null, visitor: "v-g1a2", status: "AI_HANDLING", mode: "AI",
      msgs: [
        ["SYSTEM", "بدأت محادثة جديدة من ويدجت الموقع"],
        ["VISITOR", "هل عندكم بطاقات هدايا إلكترونية؟"],
        ["AI", "حياك الله! ما عندي معلومة مؤكدة عن بطاقات الهدايا الإلكترونية حاليًا، وبتأكد لك من فريق المتجر أول ما يتاح.", JSON.stringify({ citations: [], tokens: 42 })],
      ],
    },
    {
      daysAgo: 6, channel: "WIDGET", agentId: agent1.id, contactName: "نوف العنود", phone: "+966501112233", visitor: "v-g3b7", status: "ESCALATED", mode: "AI",
      escalationReason: "المعلومة غير متوفرة في قاعدة المعرفة",
      msgs: [
        ["SYSTEM", "بدأت محادثة جديدة من ويدجت الموقع"],
        ["VISITOR", "هل عندكم بطاقات هدآيا الكترونيه؟"],
        ["AI", "أهلًا نوف! هذي المعلومة غير متوفرة عندي حاليًا — سأحولك الآن لأحد زملائنا من الفريق لخدمتك بشكل أفضل.", JSON.stringify({ citations: [], tokens: 38, escalationReason: "INSUFFICIENT_INFO" })],
        ["SYSTEM", "تم تحويل المحادثة لموظف: المعلومة غير متوفرة في قاعدة المعرفة"],
      ],
    },
    {
      daysAgo: 4, channel: "WHATSAPP_SIM", agentId: agent2.id, contactName: "ماجد القحطاني", phone: "+966512223344", visitor: null, status: "ESCALATED", mode: "AI",
      escalationReason: "المعلومة غير متوفرة في قاعدة المعرفة",
      msgs: [
        ["SYSTEM", "محادثة واتساب واردة"],
        ["VISITOR", "وش رقم السجل التجاري عندكم للفاتورة؟"],
        ["AI", "حياك الله ماجد! رقم السجل التجاري غير متوفر عندي — سأحولك الآن لأحد زملائنا من الفريق لخدمتك بشكل أفضل.", JSON.stringify({ citations: [], tokens: 35, escalationReason: "INSUFFICIENT_INFO" })],
        ["SYSTEM", "تم تحويل المحادثة لموظف: المعلومة غير متوفرة في قاعدة المعرفة"],
      ],
    },
    {
      daysAgo: 3, channel: "WIDGET", agentId: agent1.id, contactName: null, visitor: "v-g9c4", status: "AI_HANDLING", mode: "AI",
      msgs: [
        ["SYSTEM", "بدأت محادثة جديدة من ويدجت الموقع"],
        ["VISITOR", "هل عندكم بطاقات هدايا إلكترونية"],
        ["AI", "مرحبًا! ما أقدر أؤكد لك توفرها الآن — أقدر أسجل رقمك ويرد عليك الفريق بتفاصيل بطاقات الهدايا؟", JSON.stringify({ citations: [], tokens: 45 })],
      ],
    },
  ];

  const convIds: string[] = [];
  for (const spec of convSpecs) {
    const created = new Date(Date.now() - spec.daysAgo * 24 * 3600 * 1000);
    const contact = spec.contactName
      ? await db.contact.create({ data: { orgId: org.id, name: spec.contactName, phone: spec.phone ?? null, channel: spec.channel } })
      : null;
    const conv = await db.conversation.create({
      data: {
        orgId: org.id, agentId: spec.agentId, contactId: contact?.id ?? null, channel: spec.channel,
        status: spec.status, handlingMode: spec.mode, visitorId: spec.visitor ?? null,
        assignedUserId: spec.assigned ? staff.id : null, escalationReason: spec.escalationReason ?? null,
        title: contact?.name ?? "زائر الموقع", lastMessageAt: new Date(created.getTime() + spec.msgs.length * 60_000), createdAt: created,
      },
    });
    convIds.push(conv.id);
    let i = 0;
    for (const [sender, text, metaOverride] of spec.msgs) {
      const at = new Date(created.getTime() + i * 90_000);
      await db.message.create({
        data: {
          conversationId: conv.id, orgId: org.id, senderType: sender, content: text,
          deliveryStatus: "SENT",
          meta:
            metaOverride !== undefined
              ? metaOverride
              : sender === "AI"
                ? JSON.stringify({ citations: [{ sourceId: k2.id, title: "سياسة الشحن والتوصيل", idx: 0, score: 0.42 }], tokens: Math.ceil(text.length / 3) })
                : sender === "AGENT"
                  ? JSON.stringify({ note: false })
                  : null,
          createdAt: at,
        },
      });
      i++;
    }
    await db.analyticsEvent.create({ data: { orgId: org.id, agentId: spec.agentId, eventType: "conversation_started", entityRef: conv.id, occurredAt: created } });
    if (spec.status === "ESCALATED" || spec.status === "HUMAN_HANDLING") {
      await db.analyticsEvent.create({ data: { orgId: org.id, agentId: spec.agentId, eventType: "escalated", entityRef: conv.id, metadata: JSON.stringify({ reason: spec.escalationReason ?? "غير محدد" }), occurredAt: created } });
    }
  }

  // ── Leads ──
  const leadSpecs: [name: string, phone: string | null, interest: string | null, status: string, daysAgo: number, convIdx: number | null][] = [
    ["لمى الشهري", "+966566777888", "طقم الهدايا الفاخر", "NEW", 3, 5],
    ["فهد المطيري", "+966551234567", "طلب بالجملة لمكتبه", "CONTACTED", 20, 1],
    ["منال العتيبي", "+966509876543", "فاتورة ضريبية للشركات", "QUALIFIED", 14, 2],
    ["عبدالعزيز الغامدي", "+966577111222", "عطور مؤسسية لفندق", "CONVERTED", 26, null],
    ["ريم الزهراني", null, "هدية زفاف", "LOST", 18, null],
  ];
  for (const [name, phone, interest, status, daysAgo, convIdx] of leadSpecs) {
    // The conversation seeds above already create contacts for the personas
    // that chat before becoming leads (same org+phone) — reuse that contact
    // instead of blind-create. A bare create P2002-aborted the whole seed
    // mid-run, and ensureDemoData's concurrent-seed recovery then reported
    // success on a truncated dataset (0 leads / 0 appointments).
    const contact =
      phone
        ? (await db.contact.findFirst({ where: { orgId: org.id, phone } })) ??
          (await db.contact.create({ data: { orgId: org.id, name, phone, channel: "WIDGET" } }))
        : await db.contact.create({ data: { orgId: org.id, name, phone, channel: "WIDGET" } });
    await db.lead.create({
      data: {
        orgId: org.id, contactId: contact.id, conversationId: convIdx !== null ? convIds[convIdx] ?? null : null,
        name, phone, interest, status, assignedUserId: status === "NEW" ? null : staff.id, source: "WIDGET",
        createdAt: new Date(Date.now() - daysAgo * 24 * 3600 * 1000),
      },
    });
    await db.analyticsEvent.create({ data: { orgId: org.id, eventType: "lead_created", entityRef: contact.id, occurredAt: new Date(Date.now() - daysAgo * 24 * 3600 * 1000) } });
  }

  // ── Appointments ──
  const apptSpecs: [service: string, daysAhead: number, status: string, daysAgo: number][] = [
    ["استشارة عطور مخصصة", 2, "CONFIRMED", 5],
    ["ورشة صناعة العطور", 5, "REQUESTED", 4],
    ["استشارة عطور مخصصة", -3, "COMPLETED", 12],
    ["قياس عطري خاص", 7, "REQUESTED", 1],
  ];
  for (const [service, daysAhead, status, daysAgo] of apptSpecs) {
    const date = new Date(Date.now() + daysAhead * 24 * 3600 * 1000);
    const dateStr = date.toISOString().slice(0, 10);
    await db.appointmentRequest.create({
      data: { orgId: org.id, service, preferredDate: dateStr, preferredTime: ["17:00", "19:30", "16:00", "20:00"][Math.floor(Math.random() * 4)], status, timezone: "Asia/Riyadh", createdAt: new Date(Date.now() - daysAgo * 24 * 3600 * 1000) },
    });
  }

  // ── Canned responses (ISSUE-127 C2) ──
  await db.cannedResponse.createMany({
    data: DEMO_CANNED.map(([title, body]) => ({ orgId: org.id, title, body })),
  });

  // ── Usage history (30 days, aligned with analytics) ──
  // Built as arrays and written with createMany — ~700 sequential inserts took
  // tens of seconds on SQLite.
  const usageRows: Prisma.UsageRecordCreateManyInput[] = [];
  const analyticsRows: Prisma.AnalyticsEventCreateManyInput[] = [];
  for (let d = 29; d >= 0; d--) {
    const perDay = 3 + Math.floor(Math.abs(Math.sin(d * 7.3)) * 14);
    for (let m = 0; m < perDay; m++) {
      const at = new Date(Date.now() - d * 24 * 3600 * 1000 - m * 37 * 60_000);
      const inTok = 400 + Math.floor(Math.random() * 900);
      const outTok = 80 + Math.floor(Math.random() * 260);
      usageRows.push({
        orgId: org.id, agentId: Math.random() > 0.3 ? agent1.id : agent2.id, operation: "CHAT",
        model: "auto", inputTokens: inTok, outputTokens: outTok,
        providerCost: Math.round(((inTok / 1e6) * 0.06 + (outTok / 1e6) * 0.24) * 1e6) / 1e6,
        billableUnits: 1, createdAt: at,
      });
      analyticsRows.push({ orgId: org.id, eventType: "message_sent", occurredAt: at });
    }
  }
  await db.usageRecord.createMany({ data: usageRows });
  await db.analyticsEvent.createMany({ data: analyticsRows });

  // ── Product journey funnel events (ISSUE-110 phase 7) ──
  // The demo org tells its intended story end-to-end — these are the same
  // rows a real workspace accumulates on its way to value (signup → source →
  // grounded answer → publish → first live conversation → paid plan, matching
  // the seeded planActivatedAt 20 days ago). Inside the fresh-org creation
  // path, so re-seeds stay idempotent. Platform funnels exclude demo orgs.
  await db.analyticsEvent.createMany({
    data: [
      { orgId: org.id, eventType: "signup_completed", occurredAt: new Date(Date.now() - 30 * 24 * 3600 * 1000) },
      { orgId: org.id, eventType: "first_source_added", occurredAt: new Date(Date.now() - 29 * 24 * 3600 * 1000) },
      { orgId: org.id, eventType: "first_grounded_answer", occurredAt: new Date(Date.now() - 28 * 24 * 3600 * 1000) },
      { orgId: org.id, eventType: "agent_published", occurredAt: new Date(Date.now() - 26 * 24 * 3600 * 1000) },
      { orgId: org.id, eventType: "first_live_conversation", occurredAt: new Date(Date.now() - 25 * 24 * 3600 * 1000) },
      { orgId: org.id, eventType: "upgrade_completed", occurredAt: new Date(Date.now() - 20 * 24 * 3600 * 1000) },
    ],
  });

  // ── Audit trail ──
  await db.auditEvent.create({ data: { orgId: org.id, actorRef: DEMO_EMAIL, action: AUDIT_ACTIONS.ORG_UPDATE, metadata: JSON.stringify({ created: true }), occurredAt: new Date(Date.now() - 30 * 24 * 3600 * 1000) } });
  await db.auditEvent.create({ data: { orgId: org.id, actorRef: DEMO_EMAIL, action: "agent.create", resourceRef: agent1.id, occurredAt: new Date(Date.now() - 27 * 24 * 3600 * 1000) } });
  await db.auditEvent.create({ data: { orgId: org.id, actorRef: DEMO_EMAIL, action: "agent.publish", resourceRef: agent1.id, occurredAt: new Date(Date.now() - 26 * 24 * 3600 * 1000) } });
  await db.auditEvent.create({ data: { orgId: org.id, actorRef: DEMO_EMAIL, action: "channel.connect", resourceRef: "WHATSAPP", metadata: JSON.stringify({ sandbox: true }), occurredAt: new Date(Date.now() - 15 * 24 * 3600 * 1000) } });

  await ensurePublicDemoAgent(org.id);
  return { orgId: org.id, userId: user.id };
}


/** ISSUE-127 C2 — backfills the canned kit for demo orgs seeded BEFORE the
 *  feature existed (same "ensure exists" spirit as ensurePublicDemoAgent).
 *  Skips any org that already has canned responses, so an owner's curated or
 *  emptied kit is never duplicated or resurrected behind their back. */
async function ensureDemoCannedResponses(orgId: string) {
  const existing = await db.cannedResponse.count({ where: { orgId } });
  if (existing > 0) return;
  await db.cannedResponse.createMany({
    data: DEMO_CANNED.map(([title, body]) => ({ orgId, title, body })),
  });
}

async function ensurePublicDemoAgent(orgId: string) {
  const existing = await db.agent.findUnique({ where: { publicId: PUBLIC_DEMO_AGENT_ID } });
  if (existing) return;
  const agent = await db.agent.upsert({
    where: { publicId: PUBLIC_DEMO_AGENT_ID },
    create: {
      orgId, publicId: PUBLIC_DEMO_AGENT_ID, name: "سالم — مساعد المتجر",
      description: "الوكيل التجريبي العام لمتجر الرياض للعطور",
      purpose: "SUPPORT", status: "ACTIVE", defaultLanguage: "ar", tone: "SAUDI", responseLength: "BALANCED",
      greeting: "حياك الله في متجر الرياض للعطور! كيف أقدر أخدمك اليوم؟",
      instructions: "أنت الوكيل التجريبي لمتجر الرياض للعطور على الموقع العام. أجب من المعرفة فقط وبلغة الزائر.",
      actions: JSON.stringify({ captureLead: true, escalateOnUnknown: true }),
      widgetConfig: JSON.stringify({ color: WIDGET_DEFAULT_COLOR, position: "end", welcomeMessage: "حياك الله! اسأل عن أي عطر أو طلبك وأنا حاضر 🌟", displayName: "سالم" }),
    },
    update: {},
  });
  for (const [title, text] of [
    ["نبذة عن المتجر والمنتجات", STORE_ABOUT],
    ["سياسة الشحن والتوصيل", SHIPPING_FAQ],
    ["سياسة الإرجاع والاستبدال", RETURNS_FAQ],
    ["طرق الدفع والفواتير", PAYMENT_FAQ],
    ["خدمات وورش المتجر", SERVICES_DOC],
  ] as const) {
    const ks = await db.knowledgeSource.create({ data: { orgId, agentId: agent.id, type: "TEXT", title, status: "PENDING" } });
    await seedChunks(db, ks.id, orgId, agent.id, text);
  }
  await db.knowledgeSource.updateMany({ where: { agentId: agent.id }, data: { status: "READY", lastProcessedAt: new Date(), language: "ar" } });
  invalidateRagCache(orgId); // PERF-1: demo seed wrote chunks into an org the cache may hold
}

/** Seeds demo data into an EXISTING organization (button "تحميل بيانات تجريبية"). */
export async function seedDemoIntoOrg(orgId: string) {
  const demo = await db.organization.findUnique({ where: { slug: DEMO_SLUG } });
  if (demo && demo.id === orgId) return; // already demo
  // Copy the public demo agent knowledge into this org as a starter agent.
  const existingAgent = await db.agent.findFirst({ where: { orgId, name: { contains: "سالم" } } });
  if (existingAgent) return;
  // Entitlement enforcement — the seed creates 1 agent + 5 knowledge sources,
  // so it must respect the plan caps like every other creation path.
  const e = await getEntitlements(orgId);
  if (e.usedAgents >= e.agents) {
    throw new HttpError(API_ERROR_CODES.QUOTA, `خطتك تسمح بـ ${e.agents} وكلاء — قم بالترقية أو احذف وكيلًا لإضافة البيانات التجريبية`, 429);
  }
  if (e.usedSources + 5 > e.knowledgeSources) {
    throw new HttpError(API_ERROR_CODES.QUOTA, `تحتاج ${5 - Math.max(0, e.knowledgeSources - e.usedSources)} مصادر معرفة متاحة إضافية لتحميل البيانات التجريبية — قم بالترقية أو احذف مصدرًا`, 429);
  }
  // The WHOLE post-guard creation (agent + 5 sources + chunks + audit) runs in
  // ONE interactive transaction: a mid-seed failure (OOM, restart, constraint)
  // previously left an orphan half-seeded agent whose re-seed was blocked by
  // the `existingAgent` guard above. Rolled-back rows make re-seeding possible.
  // Race-tolerant: two concurrent seeds can pass the guards; the publicId
  // unique constraint arbitrates — the loser commits an empty transaction and
  // adopts the winner's agent (it seeds its own knowledge concurrently).
  await db.$transaction(async (tx) => {
    const agent = await tx.agent
      .create({
        data: {
          orgId, publicId: `demo-${orgId.replace(/[^a-zA-Z0-9]/g, "").slice(0, 24)}`, name: "سالم — مساعد المتجر (تجريبي)",
          description: "وكيل تجريبي جاهز بمعرفة متجر الرياض للعطور — جرّبه وعدّل معرفته بحرية.",
          purpose: "SUPPORT", status: "ACTIVE", defaultLanguage: "ar", tone: "SAUDI", responseLength: "BALANCED",
          greeting: "حياك الله! كيف أقدر أخدمك اليوم؟",
          instructions: "أنت مساعد خدمة عملاء لمتجر عطور. أجب من المعرفة المرفقة فقط.",
          actions: JSON.stringify({ captureLead: true, escalateOnUnknown: true }),
          widgetConfig: JSON.stringify({ color: WIDGET_DEFAULT_COLOR, position: "end", welcomeMessage: "حياك الله! اسألني عن أي شي 🌟", displayName: "سالم" }),
        },
      })
      .catch(async (err) => {
        if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
          const winner = await tx.agent.findFirst({ where: { orgId, name: { contains: "سالم" } } });
          if (winner) return null; // the concurrent request seeds knowledge for it
        }
        throw err;
      });
    if (!agent) return;
    for (const [title, text] of [
      ["نبذة عن المتجر والمنتجات", STORE_ABOUT],
      ["سياسة الشحن والتوصيل", SHIPPING_FAQ],
      ["سياسة الإرجاع والاستبدال", RETURNS_FAQ],
      ["طرق الدفع والفواتير", PAYMENT_FAQ],
      ["خدمات وورش المتجر", SERVICES_DOC],
    ] as const) {
      const ks = await tx.knowledgeSource.create({ data: { orgId, agentId: agent.id, type: "TEXT", title, status: "PENDING" } });
      await seedChunks(tx, ks.id, orgId, agent.id, text);
    }
    await tx.knowledgeSource.updateMany({ where: { agentId: agent.id }, data: { status: "READY", lastProcessedAt: new Date(), language: "ar" } });
    await tx.auditEvent.create({ data: { orgId, action: "demo.seed", actorType: "SYSTEM" } });
  });
  invalidateRagCache(orgId); // PERF-1: seed committed — cache (if warm) must not serve the pre-seed org
}
