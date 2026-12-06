/**
 * The phrase to ask for: `preferred` (a workspace name, an email), or
 * `fallback` when that normalises to nothing and could never be typed.
 */
export const confirmationPhrase = (preferred: string, fallback: string) =>
  normalize(preferred) ? preferred : fallback;

/**
 * Whether the typed text equals the phrase a destructive action asks for.
 * Compared after Unicode normalisation (NFKC), folding Arabic-Indic and
 * Persian digits to ASCII, trimming and collapsing runs of whitespace, so
 * stray spaces, a differently composed Arabic letter or an Arabic keyboard do
 * not block a deliberate confirmation. Case matters, as it does in the phrase.
 * A phone-number phrase ("+966 50 123 4567") is compared digits only, so the
 * "+", spaces, hyphens and parentheses need not be typed.
 */
export const matchesConfirmation = (typed: string, phrase: string) => {
  const expected = normalize(phrase);
  if (!expected) return false;
  if (PHONE_LIKE.test(expected)) {
    return digitsOnly(normalize(typed)) === digitsOnly(expected);
  }
  return normalize(typed) === expected;
};

const PHONE_LIKE = /^\+?[\d\s().-]*\d[\d\s().-]*$/;

const ARABIC_INDIC_ZERO = 0x0660;
const PERSIAN_ZERO = 0x06f0;

const foldDigits = (value: string) =>
  value
    .replace(/[\u0660-\u0669]/g, (d) =>
      String(d.charCodeAt(0) - ARABIC_INDIC_ZERO),
    )
    .replace(/[\u06f0-\u06f9]/g, (d) => String(d.charCodeAt(0) - PERSIAN_ZERO));

const digitsOnly = (value: string) => value.replace(/\D/g, "");

const normalize = (value: string) =>
  foldDigits(value.normalize("NFKC")).replace(/\s+/g, " ").trim();
