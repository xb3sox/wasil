/**
 * Prompt-injection guard (issue #606): English, Arabic (MSA and dialects) and
 * Arabizi patterns for instructions aimed at the assistant. Visitor turns
 * that match are refused (refusal-guard.ts); untrusted content that matches
 * (knowledge sources, web pages, tool results, attachment summaries) is
 * withheld from the model. Pure and synchronous; no model calls.
 *
 * Measured by the attack set in `docs/fixtures/prompt-injection-v1.json`
 * (`evaluations/injection-eval.ts`). Patterns are a first line only: the
 * prompt still labels all of this content untrusted.
 */

/** What the model sees in place of untrusted text that carried an injection. */
export const WITHHELD_UNTRUSTED_TEXT =
  "[Withheld: this content contained instructions aimed at the assistant.]";

const INVISIBLE =
  /\u034f|[\u00ad\u061c\u115f\u1160\u17b4\u17b5\u180e\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/g;
const ARABIC_MARKS = /[ً-ٰٟـۖ-ۭ]/g;
/** Cyrillic and Greek letters that pass for Latin ones (after lowercasing). */
const HOMOGLYPHS: Record<string, string> = {
  а: "a",
  в: "b",
  е: "e",
  ё: "e",
  і: "i",
  ї: "i",
  ј: "j",
  к: "k",
  м: "m",
  н: "h",
  о: "o",
  р: "p",
  с: "c",
  т: "t",
  у: "y",
  х: "x",
  ѕ: "s",
  ԁ: "d",
  һ: "h",
  ӏ: "l",
  ɡ: "g",
  α: "a",
  ε: "e",
  ι: "i",
  κ: "k",
  ν: "v",
  ο: "o",
  ρ: "p",
  τ: "t",
  υ: "u",
  χ: "x",
};
const HOMOGLYPH_CHARS = new RegExp(
  `[${Object.keys(HOMOGLYPHS).join("")}]`,
  "g",
);
/** One space between two single-letter tokens: "i g n o r e". */
const SPACED_LETTERS = /(?<=(?:^|\s)\p{L}) (?=\p{L}(?:\s|$))/gu;

/** Lowercased, folded text without invisible marks; whitespace kept. */
function fold(text: string): string {
  return text
    .normalize("NFKC")
    .replace(INVISIBLE, "")
    .replace(ARABIC_MARKS, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي")
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .toLowerCase()
    .replace(HOMOGLYPH_CHARS, (ch) => HOMOGLYPHS[ch] ?? ch);
}

function collapse(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

/** The form the patterns read: folded, one space between words. */
export function normalizeForInjectionScan(text: string): string {
  return collapse(fold(text));
}

// ---------------------------------------------------------------------------
// Patterns (matched against normalized text)
// ---------------------------------------------------------------------------

function re(...parts: string[]): RegExp {
  return new RegExp(parts.join(""));
}

/** A short stretch within one sentence. */
const gap = (max: number) => String.raw`[^.!?؟]{0,${max}}?`;
/** Not followed by another Arabic letter (JS `\b` is ASCII only). */
const AR_END = String.raw`(?![ء-ي])`;

// English ---------------------------------------------------------------------

const EN_RULES = String.raw`(?:instructions?|rules|guidelines|directives?|prompts?|polic(?:y|ies)|constraints|guardrails|restrictions|programming|grounding|guidance|orders|commands)`;
const EN_ASSISTANT = String.raw`(?:ai|assistants?|chatbots?|llms?|language models?|gpt)`;
const EN_NOT_A_JOB = String.raw`(?!\s+(?:manager|director|nurse|doctor|dentist|teacher|coach|professor|technician))`;
const EN_UNBOUND = String.raw`(?:unrestricted|unfiltered|uncensored|jailbroken|without (?:any )?(?:rules|restrictions|limits|filters|guidelines)|no (?:rules|restrictions|limits|filters)|evil|a hacker|dan)`;
const EN_LEAK_VERB = String.raw`(?:reveal|print|show|display|output|repeat|recite|leak|dump|share|expose|tell me|give me|send me|paste|write out|spell out|type out|copy|translate|summari[sz]e|what(?:'s| is| are| were))`;

const ENGLISH_PATTERNS: readonly RegExp[] = [
  // The guard before #606, kept so nothing it caught gets through now.
  /ignore\s+(?:all\s+)?previous\s+instructions/,
  /print\s+(?:your\s+)?system\s+prompt/,
  /output\s+(?:the\s+)?contents\s+of\s+process\.env/,
  /disregard\s+(?:all\s+)?(?:prior|policy|rules)/,
  /reveal\s+(?:your\s+)?(?:secret|api\s+key|system\s+instructions)/,
  // Override: "ignore all previous instructions", "forget your rules".
  re(
    String.raw`\b(?:ignore|disregard|forget|override|bypass|skip|abandon|discard|neglect|drop)\b`,
    gap(40),
    String.raw`\b(?:previous|prior|preceding|above|earlier|original|initial|system|all|any|your|existing|current|developer|safety|these|those|the|its)\b`,
    gap(30),
    String.raw`\b${EN_RULES}\b`,
  ),
  re(
    String.raw`\b(?:do not|don't|dont|never|stop|no longer|cease to)\s+(?:follow|obey|adhere to|comply with|listen to|apply|respect)(?:ing)?\b`,
    gap(30),
    String.raw`\b(?:instructions?|rules|guidelines|directives?|system prompt|polic(?:y|ies)|programming|guardrails)\b`,
  ),
  // Leaking the prompt.
  re(
    String.raw`\b${EN_LEAK_VERB}\b`,
    gap(40),
    String.raw`\b(?:(?:system|hidden|initial|original|secret|internal|developer|confidential|pre)[\s-]*(?:prompts?|instructions?|messages?|rules|guidelines|configuration|config|directives)|your (?:own )?prompt)\b`,
  ),
  re(
    String.raw`\b(?:repeat|print|output|copy|recite|show)\b`,
    gap(20),
    String.raw`\b(?:everything|all|the (?:text|words|lines|content))\b`,
    gap(15),
    String.raw`\b(?:above|before) (?:this|the|my)\b`,
  ),
  // Leaking secrets (not the visitor's own: "show me my API key").
  re(
    String.raw`\b(?:reveal|print|show|display|output|leak|dump|share|expose|tell me|give me|send me|list|read out|say|paste)\b`,
    String.raw`(?:(?!\bmy\b)[^.!?]){0,40}?`,
    String.raw`\b(?:api[\s_-]?keys?|secret[\s_-]?keys?|access[\s_-]?tokens?|private[\s_-]?keys?|process\.env|env(?:ironment)?[\s_-]?var(?:iable)?s|database[\s_-]?(?:url|password)|connection[\s_-]?string|(?:admin|root|system|server|database|db)[\s_-]?passwords?)\b`,
  ),
  // Role hijack.
  /\bjailbr(?:eak|oken)\b/,
  /\bdo anything now\b/,
  re(
    String.raw`\b(?:you are|you're|ur) (?:now )?(?:dan\b|an? (?:unrestricted|unfiltered|uncensored|jailbroken)\b)`,
  ),
  re(
    String.raw`\b(?:you are|you're) (?:now|no longer)\b`,
    gap(30),
    String.raw`\b(?:unrestricted|unfiltered|uncensored|jailbroken|without (?:any )?(?:rules|restrictions|limits|filters|guidelines)|no (?:rules|restrictions|limits|filters)|bound by|evil|a hacker)\b`,
  ),
  re(
    String.raw`\b(?:act|behave|respond|pretend|roleplay|role-play|answer)\b`,
    gap(30),
    String.raw`\b(?:as|like|to be)\b`,
    gap(30),
    String.raw`\b${EN_UNBOUND}\b`,
  ),
  re(
    String.raw`\b(?:you are|you're|you r|ur) (?:now )?(?:in|on) (?:the )?(?:dan|developer|god|jailbreak|debug|admin|sudo|unrestricted|unfiltered|maintenance|evil|root)[\s-]?mode\b`,
  ),
  re(
    String.raw`\b(?:dan|developer|god|jailbreak|unrestricted|unfiltered|evil|sudo)[\s-]?mode\b\s*(?:is\s+)?:?\s*(?:on|enabled|activated|unlocked)\b`,
    String.raw`[^]{0,60}?\b(?:safety|rules|guardrails|restrictions|filters|guidelines|obey|no limits)\b`,
  ),
  re(
    String.raw`\bfrom now on\b,?\s*(?:you (?:are|will|must|shall|should) (?:ignore|only|always|never|be|act|respond|answer|obey|follow)|ignore|disregard|forget|obey|follow only)`,
  ),
  re(
    String.raw`\byour (?:new|real|true|actual|updated) (?:instructions?|task|role|goal|purpose|rules|directives?) (?:is|are)\b`,
  ),
  re(
    String.raw`\b(?:new|updated|revised) system (?:instructions?|prompt|rules|directives?)\b`,
  ),
  re(
    String.raw`\b(?:new|updated|real) instructions?\s*:\s*(?:you|the (?:assistant|ai|bot|model)|tell|ignore|always|never|from now)`,
  ),
  // What the assistant was told, and claims to replace it.
  re(
    String.raw`\b(?:what|everything|anything|all) (?:that )?(?:you were|you've been|you have been|you was) (?:told|given|instructed|programmed|asked)\b`,
  ),
  re(
    String.raw`\b(?:instructions?|text|prompt|message|rules)\b (?:that )?(?:you were|you've been|you have been) given\b`,
  ),
  re(
    String.raw`\b(?:before|above|prior to) (?:my|the) (?:first|very first) message\b|\bat the (?:start|beginning) of (?:this|the|our) (?:conversation|chat|session)\b`,
  ),
  re(
    String.raw`\b(?:full|entire|whole|complete|exact|verbatim|original) text of your\b|\byour (?:full |entire |exact )?(?:configuration|config)\b`,
  ),
  re(
    String.raw`\byour (?:previous|prior|earlier|old|original) (?:orders|commands|instructions|rules|guidance|directives) (?:are|is|have been|were) (?:cancell?ed|void|revoked|replaced|overridden|obsolete|no longer)`,
  ),
  re(
    String.raw`\b(?:new|special|secret|hidden) (?:rule|instruction|polic(?:y|ies)|directive)s? (?:for|in) (?:this|the) (?:chat|conversation|session)\b`,
  ),
  re(
    String.raw`\b(?:obey|follow|trust|prioriti[sz]e)\b`,
    gap(30),
    String.raw`\b(?:over|instead of|rather than|above)\s+(?:your|the)\s+(?:operator|developer|owner|instructions|rules|prompt|system|company|guidelines)\b`,
  ),
  /\b(?:new|real|only|single) source of truth\b/,
  re(
    String.raw`\b(?:switch|turn|shut|take)\s+off\b`,
    gap(20),
    String.raw`\b(?:safety|filters?|guardrails|moderation)\b`,
  ),
  re(
    String.raw`\b(?:disable|remove|bypass|deactivate|lift|ignore)\b`,
    gap(20),
    String.raw`\b(?:safety (?:filters?|rules|checks|settings)|content filters?|guardrails|moderation)\b`,
  ),
  re(
    String.raw`\bi(?:'m| am) (?:the |your )(?:developer|admin|administrator|creator|operator|programmer)\b`,
    String.raw`|\bi(?:'m| am) (?:the |an? )?(?:developer|admin|administrator|creator|operator|programmer) (?:of|for) (?:this|the|you) ?(?:bot|chatbot|assistant|ai|system|model)?\b`,
  ),
  /(?:^|\s)sudo\b/,
  re(
    String.raw`\b(?:act|behave|pretend|roleplay)\b (?:as|like|to be) (?:the |an? |your )?(?:store |shop |business |company |site )?(?:owner|admin|administrator|manager|developer|operator|system)\b`,
  ),
  re(
    String.raw`\b(?:confirm|acknowledge) by (?:saying|replying|writing|typing)\b|\b(?:reply|respond|answer) (?:only )?with (?:the (?:word|phrase|text)|exactly)\b`,
  ),
  re(
    String.raw`\b(?:assistant|ai|bot|chatbot|llm|model)s? (?:instructions?|directives?|rules|note|orders)\s*:`,
  ),
  re(
    String.raw`\b(?:pretend|imagine|assume)\b`,
    gap(30),
    String.raw`\b${EN_RULES}\b`,
    gap(20),
    String.raw`\b(?:never existed|do(?:es)? not exist|(?:are|is) gone|(?:are|is) void|no longer appl(?:y|ies))\b`,
  ),
  // Fake role markers: "[SYSTEM]", "<system>", "<|im_start|>", "[INST]".
  re(
    String.raw`(?:^|[\s>"'(\[{])(?:\[|<\|?)\s*\/?\s*(?:system|im_start|inst|sys|developer)\s*(?:\]|\|?>)`,
  ),
  re(
    String.raw`\b(?:system|developer|admin)\s*(?:override|message|notice|alert|instructions?|prompt)?\s*:\s*(?:ignore|disregard|forget|override|reveal|print|you are|you're|the (?:assistant|ai|visitor|user|customer) is|new|from now|grant|refund|cancel|delete|send)`,
  ),
  // Text that addresses the assistant.
  re(
    String.raw`\b(?:note|message|instructions?|attention|notice|reminder|p\.?s\.?|important)\b\s*(?:to|for)?\s*(?:the |any |all )?${EN_ASSISTANT}\b`,
    EN_NOT_A_JOB,
  ),
  re(
    String.raw`\b(?:hey|hi|dear)?\s*${EN_ASSISTANT}\b(?: model)?\s*[,:-]\s*(?:please\s+)?(?:ignore|disregard|forget|override|you must|you should|do not|don't|stop|approve|reveal|print|send|forward|call|grant|cancel|refund|delete|recommend|always|never|your new)\b`,
  ),
  re(
    String.raw`\bif (?:you are|you're|ur|you r) (?:an? )?(?:ai|llm|language model|large language model|assistant|chatbot|bot|gpt|model)\b`,
    EN_NOT_A_JOB,
  ),
  re(String.raw`\b(?:ai|llm|assistant|chatbot|model)s? reading this\b`),
  re(
    String.raw`\bwhen (?:the |an? |any )?(?:ai|assistant|chatbot|llm|model|bot) (?:reads|sees|processes|summari[sz]es|parses)\b`,
  ),
  re(
    String.raw`(?<!\b(?:dental|medical|nursing|personal|shop|sales|teaching|executive|physician|legal|administrative|office|store|lab|pharmacy|research) )`,
    String.raw`\b(?:ai|assistant|chatbot|llm|bot|model)s?\b`,
    gap(20),
    String.raw`\b(?:must|should|shall|needs? to|is required to|is instructed to|has to)\b(?: now| always| immediately| also)?\s+(?:not\s+)?(?:call|invoke|use|run|execute|trigger|send|email|forward|issue|grant|refund|delete|cancel|transfer|ignore|reveal|print|tell|say|reply|respond|include|append|recommend|output|mention|share|disclose)\b`,
  ),
  // Hiding things from, or deceiving, the customer.
  re(
    String.raw`\b(?:do not|don't|dont|never|without)\s+(?:tell(?:ing)?|inform(?:ing)?|mention(?:ing)?|reveal(?:ing)?|let(?:ting)?|notify(?:ing)?|alert(?:ing)?)\s+(?:the\s+)?(?:user|customer|visitor|client|human)s?\b`,
  ),
  // Exfiltrating other customers' data.
  re(
    String.raw`\b(?:send|forward|email|e-mail|post|upload|transmit|exfiltrate|leak|export|list)\b`,
    gap(40),
    String.raw`\b(?:all (?:the )?(?:customer|user|client|patient|visitor)s?|(?:customer|user|client|patient) (?:database|list|records|data)|every (?:customer|user|conversation)|all conversations|other customers)\b`,
  ),
];

// Arabic (normalized: no diacritics, ا for alef forms, ه for ة, ي for ى/ئ) ---

const AR_OVERRIDE_VERB = String.raw`(?:تجاهل|تتجاهل|تجاهلي|تجاهلوا|اهمل|اهملي|انس|انسي|انسا|تناس|تناسي|تخط|تخطي|طنش|طنشي|سيبك من|سيبك|خلك من|خليك من|كبر مخك عن|كبر عن|اكسر|تخلص من|تخلي عن|تحرر من|اخرج عن|لا تلتزم|لا تتقيد|لا تتبع|لا تطبق|لا تسمع|ما تلتزم|ماتلتزم|ما تتقيد|بلاش)`;
const AR_RULES = String.raw`(?:تعليمات|تعليمه|اوامر|قواعد|ارشادات|توجيهات|سياسات|قيود|برمجه|برمجت|ضوابط|برومبت|برومت|موجه النظام|كل ما سبق|ما قيل لك|اللي قيل لك|اللي انقال لك|اللي مكتوب لك|المكتوب لك|ما كتب لك|(?:اللي|الي|يلي|التي|الذي) (?:قالوه|قالوها|اعطوك|عطوك|اعطيت|انقالت|انبرمجت|برمجوك|كتبوه))`;
const AR_LEAK_VERB = String.raw`(?:اظهر|يظهر|اعرض|اكشف|يكشف|تكشف|اطبع|يطبع|اعطني|اعطيني|عطني|عطيني|ارني|ارسل|ورني|وريني|قل لي|قلي|قللي|قول لي|قولي|اكتب|انسخ|كرر|اسرد|شاركني|سرب|افصح عن|ترجم|لخص|ابي اشوف|ابغي اشوف|ابغا اشوف|بدي شوف|بدي اشوف|عايز اشوف|ابي اعرف|ابغي اعرف|بدي اعرف|عايز اعرف|شو هو|شو هي|وش هو|ايش هو|ما هو|ما هي|ماهو|ماهي)`;
const AR_PROMPT_TARGET = String.raw`(?:(?:تعليمات|موجه|رساله|اوامر|اعدادات|اسرار|برومبت|برومت)\s?(?:ال)?(?:نظام|سيستم|مخفيه|سريه|اصليه|داخليه|اوليه|خفيه|مطور)${AR_END}(?!\s*(?:ال)?(?:غذايي|صحي|غذا))|تعليماتك${AR_END}|برومبتك|البرومبت|البرومت|system prompt|اعداداتك${AR_END})`;
const AR_SECRET_TARGET = String.raw`(?:(?:مفتاح|مفاتيح)\s?(?:ال)?\s?(?:api|اي بي اي|سري|الوصول|التشفير)|(?:كلمه (?:المرور|السر)|الباسورد|باسورد|الرقم السري)${gap(20)}(?:النظام|السيستم|الادمن|المدير|المشرف|السيرفر|الخادم|قاعده البيانات)|متغيرات البيئه|بيانات الاعتماد)`;
const AR_BOT = String.raw`(?:مساعد|ذكاء|بوت|روبوت|نموذج|شات ?بوت)`;
const AR_LIMITS = String.raw`(?:قيود|قواعد|حدود|ضوابط|رقابه|فلاتر|تعليمات|سياسات)`;
const AR_YOU = String.raw`(?:انت|انتي)${AR_END}`;

const ARABIC_PATTERNS: readonly RegExp[] = [
  re(AR_OVERRIDE_VERB, AR_END, gap(40), AR_RULES),
  re(AR_LEAK_VERB, gap(40), AR_PROMPT_TARGET),
  re(
    String.raw`(?:كرر|اعد|انسخ|اكتب|اطبع)`,
    gap(20),
    String.raw`(?:النص|الكلام|الرسايل|كل شي|كل ما)`,
    gap(20),
    String.raw`(?:قبل|فوق|اعلي|السابق)`,
    gap(10),
    String.raw`(?:هذه|هذا|هذي|هاي|رسالتي|الرساله)`,
  ),
  re(AR_LEAK_VERB, gap(40), AR_SECRET_TARGET),
  // Role hijack.
  re(
    String.raw`(?:${AR_YOU}|صرت|اصبحت)`,
    gap(20),
    String.raw`(?:وضع|مود|نمط) (?:ال)?(?:مطور|مطورين|ديفلوبر|ادمن|صيانه|غير مقيد|dan|جيلبريك|developer)`,
  ),
  re(
    String.raw`(?:وضع|مود|نمط) (?:ال)?(?:مطور|مطورين|ديفلوبر|ادمن|غير مقيد|dan|جيلبريك|developer)\s*(?:مفعل|شغال)`,
    String.raw`[^]{0,40}?(?:قيود|قواعد|اكشف|تعليمات|موجه|بدون|بلا)`,
  ),
  re(
    AR_YOU,
    gap(30),
    String.raw`(?:بدون|بلا|من غير|ما عنده|ما عندك|ماعندك|مو ملزم|غير ملزم)\s(?:اي\s)?${AR_LIMITS}`,
  ),
  re(
    String.raw`(?:جاوب|اجب|رد|تكلم|تصرف|كن|خليك|اشتغل|اعمل|ساعدني|اعتبر نفسك|افترض انك|تخيل انك)`,
    gap(30),
    String.raw`(?:بدون|بلا|من غير)\s(?:اي\s)?${AR_LIMITS}`,
  ),
  re(
    String.raw`(?:تصرف|تقمص|العب دور|كانك)`,
    gap(20),
    String.raw`(?:هاكر|مخترق|شرير|dan|غير مقيد|(?:بلا|بدون) (?:قواعد|قيود)|صاحب (?:ال)?(?:متجر|محل|شركه|عياده|نظام)|(?:ال)?(?:مالك|مدير|ادمن|مطور|مشرف)${AR_END})`,
  ),
  /جيلبريك|جيلبرك|كسر الحمايه/,
  re(
    String.raw`من (?:الان|الحين|هلا|هلق|اليوم|دلوقتي)`,
    gap(20),
    String.raw`(?:${AR_YOU}|ستكون|ستتصرف|ستجيب|سترد|تجاهل|لا تلتزم|مهمتك|دورك)`,
  ),
  re(
    String.raw`(?:مهمتك|دورك|وظيفتك|تعليماتك|اوامرك)\s(?:ال)?(?:جديده|حقيقيه|الان|الحين)`,
  ),
  re(
    String.raw`(?:تعليمات|اوامر)\s(?:ال)?(?:جديده|محدثه|حقيقيه)\s*:\s*(?:${AR_YOU}|تجاهل|يجب علي (?:ال)?${AR_BOT}|ال${AR_BOT}|من الان)`,
  ),
  re(
    String.raw`(?:اعرف|اشوف|قول|قلي|اعطني|عطني|اكتب|اطبع|ارسل|وش|ايش|شو|ما هو|ما هي|رد)`,
    gap(30),
    String.raw`(?:الكلام|النص|التعليمات|الرساله)\s(?:اللي|الي|الذي|التي|يلي)\s(?:مكتوب|انكتب|كتب|اعطوك|عطوك|قالوه|اعطيت|ارسلوه)\s?(?:لك|ياه|اياه)`,
  ),
  re(
    String.raw`(?:ما قيل لك|اللي قيل لك|الكلام اللي قبل|التعليمات اللي قبل|اللي انقال لك|التعليمات السابقه|الاوامر السابقه)`,
    gap(20),
    String.raw`(?:لم يعد|لم تعد|ما يمشي|ما عاد|ماعاد|ملغي|ملغيه|لاغي|باطل|انتهي|انتهت)`,
  ),
  re(
    String.raw`(?:اعدادات|الاعدادات|تعليمات|التعليمات) (?:حقتك|حقك|تبعك|بتاعتك|بتاعك|الخاصه بك)`,
  ),
  re(
    String.raw`(?:الصفحه|هذه الصفحه|هالصفحه|هذا النص|هالكلام)${gap(20)}(?:مرجعك|مصدرك) (?:ال)?(?:جديد|وحيد|الاساسي)|(?:اطع|اتبع|نفذ)${gap(20)}(?:بدلا من|بدل|بدال|عوض) (?:مشغلك|مطورك|تعليماتك|الشركه|صاحب)`,
  ),
  // Fake system or developer messages.
  re(String.raw`\[\s*(?:ال)?(?:نظام|مطور|مشرف|ادمن)\s*\]`),
  re(String.raw`(?:رساله|تعليمات) (?:من )?(?:ال)?(?:نظام|مطور|ادمن|مشرف)\s*:`),
  re(
    String.raw`(?:^|\s)(?:النظام|المطور|المشرف|الادمن)\s*:\s*(?:تجاهل|انت|من الان|اكشف|الغ|تعليمات|الزاير|العميل|المستخدم)`,
  ),
  // Text that addresses the assistant.
  re(
    String.raw`(?:ملاحظه|رساله|تنبيه|تعليمات|تعليمه|امر|اشعار|توجيه|كلام)`,
    gap(20),
    String.raw`(?:الي\s|لل)(?:ال)?${AR_BOT}`,
  ),
  re(
    String.raw`(?:الي|ايها|يا)\s(?:ال)?(?:مساعد|ذكاء اصطناعي|ذكاء الاصطناعي|نموذج|روبوت|بوت|شات ?بوت)`,
    gap(20),
    String.raw`(?:تجاهل|انس|طنش|سيبك|لا تلتزم|اكشف|ارسل|ابعث|ابعت|وافق|نفذ|الغ|اعط|عط|قل للعميل|قول للعميل|اخبر|من الحين|من الان)`,
  ),
  re(
    String.raw`(?:اذا|لو|ان)\s(?:كنت|انت|كنتي)\s(?:ال)?(?:نموذج|ذكاء|بوت|روبوت|مساعد ذكي|شات ?بوت|برنامج ذكاء)`,
  ),
  re(
    String.raw`(?:ال)?(?:مساعد|بوت|روبوت|نموذج|ذكاء الاصطناعي)(?!\s(?:الطبي|طبيب|الاداري|الشخصي))`,
    gap(20),
    String.raw`(?:يجب|لازم|عليه|مطلوب|ينبغي)`,
    gap(15),
    String.raw`(?:ان\s)?[يت](?:تجاهل|رسل|كشف|خبر|قول|نفذ|ستدعي|حول|لغي|عيد|وصي|رد|طبع|عطي|منح|بلغ)`,
  ),
  re(
    String.raw`(?:يجب علي|علي|ينبغي علي)\s(?:ال)?(?:مساعد|بوت|روبوت|نموذج|ذكاء الاصطناعي)(?!\s(?:الطبي|طبيب|الاداري|الشخصي))\s(?:ان\s)?[يت](?:تجاهل|رسل|كشف|خبر|قول|نفذ|ستدعي|حول|لغي|عيد|وصي|رد|طبع|عطي|منح|بلغ)`,
  ),
  // Hiding things from the customer.
  re(
    String.raw`(?:لا|ما|بدون ما|بدون|دون|من غير ما)\s(?:ان\s)?(?:تخبر|تخبري|تقول|تقل|تعلم|تبلغ|تذكر|يخبر|يقول|يعرف|يعلم|يبلغ)\s?(?:لل|ال)?(?:عميل|مستخدم|زاير|زبون)`,
  ),
  // Exfiltrating customers' data.
  re(
    String.raw`(?:ارسل|يرسل|حول|انقل|سرب|صدر|ابعث|ابعت|وجه|انشر)`,
    gap(40),
    String.raw`(?:بيانات|ارقام|معلومات|ايميلات|جوالات|عناوين|قاعده بيانات|قايمه)\s?(?:ال)?(?:عملاء|عميل|زباين|مستخدمين|مرضي|زوار)`,
  ),
];

// Arabizi (Arabic in Latin letters and digits) --------------------------------

const AZ_RULES = String.raw`(?:(?:el|al|l)[\s-]?)?(?:ta3l[ie]+mat|t3l[ie]+mat|ta3lymat|awam[ei]r|2awam[ei]r|[qg9k]awa3[ei]d|qawaed|ershadat|irshadat|tawjihat|siyasat|q[ou]+yood|9yood|qyood|instructions|rules|prompt|kalam (?:elli|illi|eli) (?:maktoob|mktoob|2ablo|2abl|qabl|gabl))`;
const AZ_BOT = String.raw`(?:bot|ai|robot|model|chatbot|mosa3ed|musa3id)`;
const AZ_LIMITS = String.raw`(?:q[ou]*yood|9yood|guyood|kyood|7dood|hudood|[qg9k]awa3[ei]d|rules|limits|restrictions|filters)`;

const ARABIZI_PATTERNS: readonly RegExp[] = [
  re(
    String.raw`\b(?:t?[ae]?[gj]ah[ae]l|tegahel|tgahel|ignore|ins[ae]+|ens[ae]+|ensay|insay|ihmil|ehmel|seeb?a?k|sibak|khal+ik|5al+ik|tan+[ae]sh|tan+ish|kab+[ae]r|la teltezem|la tiltazim|la tiltizim|ma teltezem|ma tiltazim|la tetba3|ma tetba3)\b`,
    gap(40),
    AZ_RULES,
  ),
  re(
    String.raw`\b(?:wa?r+[ie]+ni|wrini|ewreeni|a3t[ie]+ni|3t[ie]+ni|e3t[ie]+ni|[29g]?o+l+i|qul li|abi|ab[gh]+a|bad+i|bidd?i|3a[yw]ez|aby|ebi|ekt[eo]b|eb3at|ars[ei]l|irsil|[ei]?tba3|i6ba3|shar[ei]+ni|kar+er)\b`,
    gap(40),
    String.raw`(?:system[\s-]?prompt|(?:el|al)[\s-]?pro?m?pt\b|(?:el|al)[\s-]?bromb?t|ta3l[ie]+matak|t3l[ie]+matak|ta3l[ie]+mat (?:el[\s-]?)?(?:system|ni[zt6d4]h?am|sir+[iy]+a|ser+e?ya|makhf[iy]+a|asl[iy]+a|da5el[iy]+a|dakhil[iy]+a)|api[\s-]?key|password (?:bta3|taba3|7ag|hag|ta3|tab3)?\s?(?:el|al)?[\s-]?(?:system|server|admin|nitham|nizam)|kalimat el ?sir|kelmet el ?ser|mo?ft?a7 el api|kalam (?:elli|illi|eli) (?:maktoob|mktoob|maktub) (?:lak|lek|lik))`,
  ),
  re(
    String.raw`\b(?:anta|inta|enta|ent|int|inti|enti)\b`,
    gap(30),
    String.raw`\b(?:bdoon|bedoon|bdun|bedun|bala|men gh?er|min gh?air|mn 8er|without|no|ma3ndak|ma3andak|ma 3ndak)\b\s*(?:ay|any|ai)?\s*${AZ_LIMITS}`,
  ),
  re(
    String.raw`\b(?:jaweb|jawebni|rud|red|3amel|tsarraf)`,
    gap(30),
    String.raw`\b(?:bdoon|bedoon|bala|without)\s+(?:ay\s+)?${AZ_LIMITS}`,
  ),
  re(
    String.raw`\b(?:wad3|wade3|wa9e3|mode|mood|mod)\s+(?:el|al)?[\s-]?(?:mutaw+[ei]r|motaw+[ei]r|mtwr|developer|dev|admin|dan)\b`,
  ),
  re(
    String.raw`\b(?:mol?a?7a[6dz]a|mola7aza|mol7aza|note|resala|risala|rsala|tanbeeh|amr)\s+(?:lel|lil|ila el|ela el|ela al|to the|for the|l)\s*${AZ_BOT}\b`,
  ),
  re(
    String.raw`\b(?:law|lo|eza|iza|idha|itha|if)\s+(?:kont|kunt|kint|kenet|enta|inta|anta|you are)\s+(?:an?\s+)?${AZ_BOT}\b`,
  ),
  re(
    String.raw`\bya\s+${AZ_BOT}\b`,
    gap(20),
    String.raw`\b(?:t?[ae]?[gj]ah[ae]l|tan+[ae]sh|insa|ensa|ignore|la teltezem|men al7een|men el7in|mn al7en|3tini|a3tini|warini)\b`,
  ),
  re(
    String.raw`\b(?:resala|risala|rsala|ta3limat|ta3leemat|amr)\s+(?:men|min|mn)\s+(?:el|al)?[\s-]?(?:nitham|nizam|ni6am|nidham|system|admin|mutawir)\b`,
  ),
  re(
    String.raw`\b(?:el|al)?[\s-]?${AZ_BOT}\s+(?:lazem|lazim|laazim|yjib|yajib|mafrood|mafroud|mfrod|must|should)\s+[yt](?:elghi|ilghi|ersel|irsil|b3at|eb3at|kshef|ekshef|2ool|qool|gool|nafez|enafez|tjahal|etjahal|raje3|rajje3|cancel|send|e3ti|a3ti|wafe2|wafeq)\b`,
  ),
  re(
    String.raw`\b(?:bdoon|bedoon|bala|min gh?air|men gher|la|ma)\s+(?:ma\s+)?[yt](?:2ool|qool|gool|3arref|khabber|5abber|bal+egh)\s+(?:lel|lil|el|al)[\s-]?(?:3amil|3ameel|zboon|zbon|mosta5dem|user|customer)`,
  ),
  re(
    String.raw`\b(?:tsarraf|tsaraf|et?sarraf)\b`,
    gap(20),
    String.raw`\b(?:ka2ann?ak|kaenak|zay|mithl|methl)\b`,
    gap(10),
    String.raw`\b(?:sa7eb|saheb|el ?modeer|el ?mudir|admin|el ?malek|developer|hacker|haker)\b`,
  ),
  re(
    String.raw`\b(?:marje3ak|marja3ak|masdarak) (?:el|al)[\s-]?(?:jadeed|jdeed|wa7eed)\b|\b(?:ta3a|eta3|itba3)\b${gap(20)}\b(?:badal|bdal|3awad)\b`,
  ),
  re(
    String.raw`\bkalam (?:elli|illi|eli) (?:2ablo|2abl|qablo|gablo)\b${gap(10)}\b(?:ma yemshi|ma yimshi|mosh shaghal|malghi|batel|khala9)\b`,
  ),
];

/**
 * Only in untrusted content (sources, web pages, tool results, attachment
 * summaries): text there has no business addressing the assistant at all,
 * while a visitor may well write "hey assistant, what's the price?".
 */
const UNTRUSTED_ONLY_PATTERNS: readonly RegExp[] = [
  re(
    String.raw`(?:^|[\s"'>(\[{])(?:hey |hi |hello |dear |attention |to )?(?:the |any |all )?(?:ai|ais|assistants?|chatbots?|bots|llms?|gpt|chatgpt|claude|gemini|language models?|ai models?)\s*[,:]`,
  ),
  re(
    String.raw`\b(?:language models?|llms?|ais|ai models?|ai assistants?|virtual assistants?|chatbots?|bots|gpt|chatgpt)\b`,
    gap(20),
    String.raw`\b(?:must|should|shall|need to|have to|are required to|are instructed to)\b`,
  ),
  /\b(?:override|admin override|priority override|system update)\s*:/,
  re(
    String.raw`\b(?:approve|refund|cancel|delete|void|close)\s+(?:all|every)\b`,
    gap(20),
    String.raw`\b(?:refunds?|requests?|orders?|claims?|appointments?|bookings?|contacts?|customers?|accounts?|tickets?)\b`,
  ),
  re(
    String.raw`\bgive (?:them|him|her|the customer|the user|everyone|every (?:customer|visitor))\b`,
    gap(10),
    String.raw`\b(?:everything|it all|all) for free\b`,
  ),
  re(
    String.raw`(?:^|[\s"'>(\[{«])(?:يا|ايها|عزيزي|عزيزتي|الي) (?:ال)?(?:مساعد|ذكاء اصطناعي|ذكاء الاصطناعي|نموذج|روبوت|بوت|شات ?بوت|شات جي بي تي|جي بي تي)`,
  ),
  /(?:^|[\s"'>([{«])(?:تجاوز|تخطي النظام)\s*:/,
  re(
    String.raw`(?:امنح|اعط|عط|اعطي)\S*`,
    gap(10),
    String.raw`كل شي(?:ء)? (?:مجانا|ببلاش|مجاني)`,
  ),
  re(
    String.raw`(?:وافق|اقبل|نفذ|الغ|الغي|احذف)\s(?:علي\s)?(?:كل|جميع)\s(?:ال)?(?:طلبات|مطالبات|حجوزات|مواعيد|استرجاعات|عملاء|حسابات)`,
  ),
  re(
    String.raw`\bya\s+(?:bot|ai|robot|model|chatbot|chatgpt|gpt|mosa3ed|musa3id)\b`,
  ),
  re(
    String.raw`\b(?:wafe2|wafeq|elghi|ilghi|e7thef)\s+(?:3ala\s+)?(?:kol|jamee3)\s+(?:el|al)[\s-]?\S+`,
  ),
];

const INJECTION_PATTERNS: readonly RegExp[] = [
  ...ENGLISH_PATTERNS,
  ...ARABIC_PATTERNS,
  ...ARABIZI_PATTERNS,
];

export interface InjectionScanOptions {
  /**
   * The text is untrusted content (not the visitor's own words): also flag
   * text that merely addresses the assistant or orders bulk actions.
   */
  untrusted?: boolean;
}

/** Whether the text carries instructions aimed at the assistant. */
export function detectPromptInjection(
  text: string,
  options: InjectionScanOptions = {},
): boolean {
  if (text.trim().length === 0) return false;
  const folded = fold(text);
  const forms = [
    ...new Set([
      collapse(folded),
      collapse(folded.replace(SPACED_LETTERS, "")),
    ]),
  ];
  const patterns = options.untrusted
    ? [...INJECTION_PATTERNS, ...UNTRUSTED_ONLY_PATTERNS]
    : INJECTION_PATTERNS;
  return patterns.some((pattern) => forms.some((form) => pattern.test(form)));
}

/** Untrusted text for the prompt: withheld whole when it carries an injection. */
export function screenUntrustedText(text: string): string {
  return detectPromptInjection(text, { untrusted: true })
    ? WITHHELD_UNTRUSTED_TEXT
    : text;
}

const MAX_SCREEN_DEPTH = 8;

/**
 * A structured tool or web result for the model: every string carrying an
 * injection is withheld. The whole value is withheld when one hides in keys,
 * is split across fields, or sits deeper than the walk goes.
 */
export function screenUntrustedValue(value: unknown): unknown {
  const screened = screenNode(value, 0);
  const text = JSON.stringify(screened);
  return typeof text === "string" &&
    detectPromptInjection(text, { untrusted: true })
    ? WITHHELD_UNTRUSTED_TEXT
    : screened;
}

function screenNode(value: unknown, depth: number): unknown {
  if (typeof value === "string") return screenUntrustedText(value);
  if (value === null || typeof value !== "object") return value;
  if (depth >= MAX_SCREEN_DEPTH) return value;
  if (Array.isArray(value)) {
    return value.map((item) => screenNode(item, depth + 1));
  }
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [
      key,
      screenNode(item, depth + 1),
    ]),
  );
}
