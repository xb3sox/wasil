import "server-only";

/**
 * Lightweight keyword sentiment classifier for customer messages
 * (Chatbase parity — "Chats, Topics, Sentiment"). No ML dependencies:
 * curated Arabic/English lexicons scored over normalized text.
 */

export type SentimentLabel = "positive" | "neutral" | "negative";

/**
 * Normalize for matching: lowercase (Latin), strip Arabic diacritics
 * (harakat U+064B–U+0652 + superscript alef U+0670) and tatweel (U+0640),
 * collapse whitespace. Hamza spellings are deliberately NOT folded (أ/ا) —
 * the lexicons below carry both variants explicitly (احسنت/أحسنت,
 * خطا/خطأ, بطيء/بطيئ, سيء/سيئ) so folding here would add nothing.
 */
function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/[\u064B-\u0652\u0670\u0640]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

// Curated lexicons — normalized once at module load. Arabic entries also
// cover the common glued-prefix forms via substring matching (المشكلة،
// والشكرا، تعبت من…), English entries use whole-word matching.
const POSITIVE_AR = [
  "شكرا", "شكرًا", "ممتاز", "رائع", "أحسنت", "احسنت", "جميل", "تمام",
  "يعطيك العافيه", "الله يعطيك", "كفو", "تسلم", "مبسوط", "حاب", "افدتني", "افدت",
];
const POSITIVE_EN = [
  "thanks", "thank", "great", "perfect", "excellent", "good", "love", "awesome",
  "helpful", "amazing", "nice", "works",
];
const NEGATIVE_AR = [
  "سيء", "سيئ", "لا يعمل", "ما يعمل", "مشكله", "مشكلة", "مشاكل", "بطيء", "بطيئ",
  "متأخر", "خطا", "خطأ", "غلط", "فشل", "لا يفيد", "ما نفع", "زعلان", "حزين",
  "مزعج", "تعبت", "مخل",
];
const NEGATIVE_EN = [
  "bad", "broken", "slow", "problem", "issues", "error", "angry", "awful",
  "worst", "useless", "fail", "failed", "late", "wrong", "hate",
  "doesn't work", "not working", "refund", "cancel",
];

type Matcher = { kind: "substring"; needle: string } | { kind: "word"; re: RegExp };

/** Escape regex metacharacters before embedding an entry into a pattern. */
function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function buildMatchers(entries: string[]): Matcher[] {
  const seen = new Set<string>();
  const out: Matcher[] = [];
  for (const entry of entries) {
    const n = normalize(entry);
    if (!n || seen.has(n)) continue;
    seen.add(n);
    if (/[\u0600-\u06FF]/.test(n) || n.includes(" ")) {
      // Arabic (incl. multi-word phrases) and cross-script phrases:
      // substring match — Arabic glues definite article / waw / prepositions
      // onto words (المشكلة، والشكرا، بالممتاز), so \b boundaries miss them.
      out.push({ kind: "substring", needle: n });
    } else {
      // Latin single words: whole-word match so "late" ≠ "translate",
      // "bad" ≠ "badge", "slow" ≠ "slowly is fine" style noise.
      out.push({ kind: "word", re: new RegExp(`\\b${escapeRe(n)}\\b`) });
    }
  }
  return out;
}

const POSITIVE_MATCHERS = buildMatchers([...POSITIVE_AR, ...POSITIVE_EN]);
const NEGATIVE_MATCHERS = buildMatchers([...NEGATIVE_AR, ...NEGATIVE_EN]);

function countHits(norm: string, matchers: Matcher[]): number {
  let hits = 0;
  for (const m of matchers) {
    if (m.kind === "substring" ? norm.includes(m.needle) : m.re.test(norm)) hits++;
  }
  return hits;
}

/**
 * Classify one message: net keyword score (positive hits − negative hits)
 * over the normalized text. Empty / very short (<2 chars) input is neutral.
 */
export function classifySentiment(text: string): SentimentLabel {
  const norm = normalize(text);
  if (norm.length < 2) return "neutral";
  const score = countHits(norm, POSITIVE_MATCHERS) - countHits(norm, NEGATIVE_MATCHERS);
  return score > 0 ? "positive" : score < 0 ? "negative" : "neutral";
}

/** Aggregate a batch of message texts into sentiment counts. */
export function summarizeSentiment(texts: string[]): {
  positive: number;
  neutral: number;
  negative: number;
  total: number;
} {
  const out = { positive: 0, neutral: 0, negative: 0, total: 0 };
  for (const text of texts) {
    out[classifySentiment(text)]++;
    out.total++;
  }
  return out;
}
