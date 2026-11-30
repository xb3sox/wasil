/**
 * Whether the typed text equals the phrase a destructive action asks for.
 * Compared after Unicode normalisation (NFKC), trimming and collapsing runs of
 * whitespace, so stray spaces or a differently composed Arabic letter do not
 * block a deliberate confirmation. Case matters, as it does in the phrase.
 */
export const matchesConfirmation = (typed: string, phrase: string) => {
  const expected = normalize(phrase);
  return expected.length > 0 && normalize(typed) === expected;
};

const normalize = (value: string) =>
  value.normalize("NFKC").replace(/\s+/g, " ").trim();
