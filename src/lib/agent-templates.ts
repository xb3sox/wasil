// Saudi business agent templates — bilingual prefills for the agent wizard's
// business step. Each template fills the description (which becomes the
// agent's instructions), the greeting, and selects the Saudi tone, so an
// owner starts from a realistic draft instead of a blank page. Everything is
// editable afterward — templates are starting points, not fixed behavior.
//
// Bilingual strings live inline (like the landing's locale-invariant specimens) because
// t() resolves strings only, and the i18n parity test only covers dict keys.

import type { AgentPurpose } from "./types";
import {
  Briefcase,
  Building2,
  ShoppingCart,
  Stethoscope,
  UtensilsCrossed,
  type LucideIcon,
} from "lucide-react";

/** IconChip accent tone — tints the template chip in the business step. */
export type TemplateTone = "primary" | "warning" | "success" | "muted";

export interface AgentTemplate {
  id: string;
  icon: LucideIcon;
  purpose: AgentPurpose;
  /** Accent tone for the tinted IconChip in the wizard chips. */
  tone: TemplateTone;
  name: { ar: string; en: string };
  /** Chip label — deliberately DISTINCT from `name` (the chips are verbs/scenarios, not the entity). */
  tagline: { ar: string; en: string };
  description: { ar: string; en: string };
  greeting: { ar: string; en: string };
}

// Bidi note: ASCII hyphens in ranges ("2-3") — a bare en-dash between digits
// breaks the RTL number run (same rule as the marketing dict).
export const AGENT_TEMPLATES: AgentTemplate[] = [
  {
    id: "ecom",
    icon: ShoppingCart,
    purpose: "SUPPORT",
    tone: "primary",
    name: { ar: "متجر إلكتروني", en: "E-commerce store" },
    tagline: { ar: "بيع أونلاين", en: "Online selling" },
    description: {
      ar: "متجر إلكتروني سعودي يبيع منتجاته ويشحن لكل مدن المملكة. الأسئلة الشائعة عنده: توفر المنتجات والمقاسات، مدة التوصيل (2-3 أيام عمل)، الشحن 25 ر.س ومجاني فوق 200 ر.س، الإرجاع خلال 14 يومًا، وطرق الدفع. المطلوب من الوكيل: يرد على الاستفسارات من قاعدة المعرفة، يساعد العميل على الاختيار، وعند رغبة العميل بإتمام الطلب يجمع الاسم ورقم الجوال والعنوان ويسلّمها للفريق.",
      en: "A Saudi online store selling its products with nationwide shipping. Common questions: product and size availability, delivery time (2-3 business days), SAR 25 shipping (free over SAR 200), the 14-day return policy, and payment methods. The agent should answer from the knowledge base, help the customer choose, and when the customer wants to order, collect their name, phone number, and address and hand them to the team.",
    },
    greeting: {
      ar: "أهلًا بك في متجرنا! كيف أقدر أساعدك — منتج معين أو استفسار عن الشحن؟",
      en: "Welcome to our store! How can I help — a specific product or a shipping question?",
    },
  },
  {
    id: "realtor",
    icon: Building2,
    purpose: "SALES",
    tone: "success",
    name: { ar: "مكتب عقاري", en: "Real-estate office" },
    tagline: { ar: "بيع وإيجار", en: "Sales & rentals" },
    description: {
      ar: "مكتب عقاري سعودي يبيع ويؤجر الفلل والشقق والأراضي. المطلوب من الوكيل: يفهم ميزانية العميل والمدينة والحي ومواصفات العقار المطلوبة (عدد الغرف، دور أرضي…)، يرشّح الخيارات المتوفرة من قاعدة المعرفة، ويرتب موعد معاينة مناسب. إذا كان العميل جادًا (ميزانية واضحة أو طلب معاينة) يسجّله كعميل محتمل مع اسمه ورقم جواله.",
      en: "A Saudi real-estate office selling and renting villas, apartments, and land. The agent should understand the customer's budget, city, district, and property requirements (rooms, ground floor, etc.), shortlist matching options from the knowledge base, and arrange a suitable viewing. When the customer is serious (clear budget or viewing request), log them as a lead with their name and phone number.",
    },
    greeting: {
      ar: "أهلًا! تبي تشتري أو تكرّي؟ قل لي ميزانيتك والحي اللي تفضّله وأرشّح لك الأنسب.",
      en: "Welcome! Buying or renting? Tell me your budget and preferred district and I'll shortlist the best matches.",
    },
  },
  {
    id: "clinic",
    icon: Stethoscope,
    purpose: "APPOINTMENTS",
    tone: "warning",
    name: { ar: "عيادة", en: "Clinic" },
    tagline: { ar: "حجوزات المرضى", en: "Patient bookings" },
    description: {
      ar: "عيادة تقدم خدماتها الطبية بمواعيد نظيمة. المطلوب من الوكيل: يرد على أسئلة الخدمات والأسعار وأوقات العمل وموقع العيادة من قاعدة المعرفة، ويستقبل طلبات المواعيد بجمع الاسم ورقم الجوال والخدمة المطلوبة والوقت المفضل. المواضيع الطبية الحساسة وحالات الطوارئ تُسلّم فورًا لموظف الاستقبال — الوكيل لا يقدّم تشخيصًا ولا نصيحة طبية إطلاقًا.",
      en: "A clinic serving patients by appointment. The agent should answer questions about services, prices, working hours, and location from the knowledge base, and take appointment requests by collecting the patient's name, phone number, required service, and preferred time. Sensitive medical topics and emergencies must be handed to reception immediately — the agent never gives a diagnosis or medical advice.",
    },
    greeting: {
      ar: "أهلًا بك في العيادة! تبي تحجز موعد أو عندك استفسار عن خدماتنا؟",
      en: "Welcome to the clinic! Would you like to book an appointment or ask about our services?",
    },
  },
  {
    id: "restaurant",
    icon: UtensilsCrossed,
    purpose: "APPOINTMENTS",
    tone: "warning",
    name: { ar: "مطعم", en: "Restaurant" },
    tagline: { ar: "حجز الطاولات", en: "Table booking" },
    description: {
      ar: "مطعم سعودي يقدم الأطباق الرئيسية والمشاوي، مع خدمة التيك أواي والتوصيل. المطلوب من الوكيل: يرد على أسئلة قائمة الطعام والأسعار وأوقات العمل ومناطق التوصيل من قاعدة المعرفة، ويستقبل طلبات حجز الطاولات (عدد الأشخاص والوقت واسم صاحب الحجز ورقمه) وطلبات الطلب الخارجي، ويسلّمها للفريق للتأكيد.",
      en: "A Saudi restaurant serving main dishes and grills, with takeaway and delivery. The agent should answer menu, pricing, working-hours, and delivery-area questions from the knowledge base, take table reservations (party size, time, guest name and phone) and takeaway or delivery orders, and hand them to the team for confirmation.",
    },
    greeting: {
      ar: "أهلًا وسهلًا! تحب تحجز طاولة أو تسأل عن قائمة اليوم؟",
      en: "Welcome! Would you like to book a table or ask about today's menu?",
    },
  },
  {
    id: "pro",
    icon: Briefcase,
    purpose: "SALES",
    tone: "success",
    name: { ar: "خدمات مهنية", en: "Professional services" },
    tagline: { ar: "استشارات وتأهيل", en: "Consulting & qualifying" },
    description: {
      ar: "مكتب خدمات مهنية (محاسبة، استشارات إدارية، تأسيس شركات). المطلوب من الوكيل: يرد على أسئلة الخدمات والأسعار والخطوات والمستندات المطلوبة من قاعدة المعرفة، يؤهّل العميل بنوع النشاط ومرحلته واحتياجه، وعند الجدية يرتّب استشارة مع المختص ويسجّل بيانات العميل (الاسم، رقم الجوال، نوع الخدمة).",
      en: "A professional-services firm (accounting, management consulting, company formation). The agent should answer service, pricing, process, and required-document questions from the knowledge base, qualify the customer by business type, stage, and need, and when they are serious, arrange a consultation with the right specialist and record their details (name, phone, service type).",
    },
    greeting: {
      ar: "أهلًا بك! قل لي نشاطك والخدمة اللي تحتاجها وأرشدك للمسار الصحيح.",
      en: "Welcome! Tell me about your business and the service you need, and I'll point you to the right path.",
    },
  },
];
