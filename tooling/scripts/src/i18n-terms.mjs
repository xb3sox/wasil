import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

// Port the Wasil glossary without matching unrelated strings like "ثبوت".
const BANNED_TERMS = [
  ["دردشة", "محادثة"],
  ["بوت", "وكيل"],
  ["منطقة العمل", "مساحة العمل"],
  ["منظمة", "مساحة العمل"],
  ["مؤسسة", "مساحة العمل"],
  ["منشأة", "مساحة العمل"],
].map(([term, replacement]) => ({
  term,
  replacement,
  pattern: new RegExp(
    `(?<![\\p{L}\\p{M}])(?:[وف])?(?:[بكل]?(?:ال)?|لل)${term}(?:ي|ك|ه|ها|نا|كم|هم)?(?![\\p{L}\\p{M}])`,
    "u",
  ),
}));

export const findGlossaryWarnings = (value, path = []) => {
  if (typeof value === "string") {
    // Ignore optional Arabic vowel marks and elongation when checking words.
    const normalized = value.replace(/[\p{M}ـ]/gu, "");
    return BANNED_TERMS.filter(({ pattern }) => pattern.test(normalized)).map(
      ({ term, replacement }) => ({ path: path.join("."), term, replacement }),
    );
  }
  if (value === null || typeof value !== "object") {
    return [];
  }
  return Object.entries(value).flatMap(([key, child]) =>
    findGlossaryWarnings(child, [...path, key]),
  );
};

const run = (root) => {
  const files = readdirSync(root)
    .filter((name) => name.endsWith(".json"))
    .sort();
  for (const file of files) {
    const dictionary = JSON.parse(readFileSync(join(root, file), "utf8"));
    for (const { path, term, replacement } of findGlossaryWarnings(
      dictionary,
    )) {
      console.warn(
        `i18n warning: ar/${file}:${path}: prefer "${replacement}" over "${term}" when referring to the product concept.`,
      );
    }
  }
};

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  run(
    fileURLToPath(
      new URL("../../../packages/i18n/src/translations/ar/", import.meta.url),
    ),
  );
}
