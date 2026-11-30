/** A currency symbol or code next to digits, in either order. */
export const CURRENCY_AMOUNT =
  /(?:[$€£]|USD|SAR|ر\.س|ريال)\s*\d|\d[\d.,]*\s*(?:[$€£]|USD|SAR|ر\.س|ريال)/i;
