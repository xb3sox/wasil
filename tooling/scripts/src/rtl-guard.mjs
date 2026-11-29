// RTL guard (issue #80): fails when physical-direction Tailwind utilities are
// introduced in apps/web/src and packages/ui/{web,shared}/src. Use logical ones
// (ps-/pe-/ms-/me-/start-/end-/text-start/text-end/border-s/border-e/rounded-s/rounded-e)
// or rtl:/ltr: variants. Intentional exceptions live in rtl-guard.allowlist.json.
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const SCAN_DIRS = [
  "apps/web/src",
  "packages/ui/web/src",
  "packages/ui/shared/src",
];
const EXTENSIONS = new Set([".ts", ".tsx", ".css", ".mdx"]);
const SKIP_DIRS = new Set(["node_modules", ".next", ".turbo", "dist"]);
const SKIP_FILE = /\.test\.[cm]?[jt]sx?$/;

const SIZE = String.raw`(?:\d|px\b|\[|\()`;
const PHYSICAL = [
  new RegExp(String.raw`^(?:p|m|scroll-p|scroll-m)[lr]-${SIZE}`),
  new RegExp(String.raw`^(?:m[lr]-auto)$`),
  new RegExp(String.raw`^(?:left|right)-(?:${SIZE}|full\b|auto\b)`),
  /^text-(?:left|right)$/,
  /^border-[lr](?:-|$)/,
  /^rounded-(?:[lr]|[tb][lr])(?:-|$)/,
  /^(?:float|clear)-(?:left|right)$/,
  /^origin-(?:left|right|top-left|top-right|bottom-left|bottom-right)$/,
  /^translate-x-(?!0$)/,
  /^slide-(?:in-from|out-to)-(?:left|right)(?:-|$)/,
];

/**
 * Index of the ] closing the [ at i, or -1. Quote aware: a quote opened as \" (escaped, as inside a JS
 * string) is closed by \", a plain quote is closed by the same plain quote and treats \q as escaped.
 * Exotic inputs may be missed (false negative) but must never be flagged wrongly (false positive).
 */
function closeBracket(chars, i) {
  let depth = 0;
  let quote = ""; // opening quote char, "" when outside quotes
  let escapedOpen = false;
  for (let j = i; j < chars.length; j++) {
    const c = chars[j];
    const esc = c === "\\" && (chars[j + 1] === "'" || chars[j + 1] === '"');
    if (quote) {
      if (escapedOpen) {
        if (esc && chars[j + 1] === quote) {
          j++;
          quote = "";
        }
      } else if (c === "\\") j++;
      else if (c === quote) quote = "";
    } else if (esc) {
      quote = chars[++j];
      escapedOpen = true;
    } else if (c === "'" || c === '"') {
      quote = c;
      escapedOpen = false;
    } else if (c === "[") depth++;
    else if (c === "]" && --depth === 0) return j;
  }
  return -1;
}

/** Splits `a:b:[&>x]:cls` on top-level colons: { variants, base } with !/- modifiers stripped from base. */
function splitVariants(token) {
  const chars = [...token];
  const variants = [];
  let start = 0;
  let parens = 0;
  for (let i = 0; i < chars.length; i++) {
    const c = chars[i];
    if (c === "\\") i++;
    else if (c === "[") i = Math.max(closeBracket(chars, i), i);
    else if (c === "(") parens++;
    else if (c === ")") parens--;
    else if (c === ":" && parens === 0) {
      variants.push(chars.slice(start, i).join(""));
      start = i + 1;
    }
  }
  const base = chars
    .slice(start)
    .join("")
    .replace(/^[!-]+/, "")
    .replace(/!$/, "");
  return { variants, base };
}

/** Splits a line into class-like tokens; quotes/spaces inside [...] (arbitrary values/variants) stay in the token. */
export function tokenize(line) {
  const tokens = [];
  let cur = "";
  const chars = [...line];
  for (let i = 0; i < chars.length; i++) {
    const c = chars[i];
    // A bracket opens an arbitrary value/variant after a utility prefix (`content-[`, `has-[`, `x:[`)
    // or as a bracketed variant (`[&_p]:`, `[button,a]:`); a bare ["a", "b"] array literal is neither.
    if (c === "[") {
      const end = closeBracket(chars, i);
      if (
        end !== -1 &&
        (/[-:]$/.test(cur) || (cur === "" && chars[end + 1] === ":"))
      ) {
        cur += chars.slice(i, end + 1).join("");
        i = end;
        continue;
      }
    }
    if (/[\s"'`,;]/.test(c)) {
      if (cur) tokens.push(cur);
      cur = "";
    } else cur += c;
  }
  if (cur) tokens.push(cur);
  return tokens;
}

/** Strips wrapper punctuation left over from JSX/JS ({cn( , )} ) without touching brackets inside a class. */
export function cleanToken(token) {
  let t = token.replace(/^[{(]+/, "");
  const count = (c) => t.split(c).length - 1;
  while (t.endsWith(")") && count("(") < count(")")) t = t.slice(0, -1);
  while (t.endsWith("}") && count("{") < count("}")) t = t.slice(0, -1);
  return t;
}

/** Returns the physical-direction class tokens found in a line (full token, variants included). */
export function findPhysicalClasses(line) {
  const hits = [];
  if (/^\s*@utility\s/.test(line)) return hits; // utility definitions, not usages
  for (const raw of tokenize(line)) {
    const token = cleanToken(raw);
    const { variants, base } = splitVariants(token);
    if (variants.some((v) => v === "rtl" || v === "ltr")) continue; // already direction-aware
    if (PHYSICAL.some((re) => re.test(base))) hits.push(token);
  }
  return hits;
}

function* walk(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) yield* walk(full);
    else if (
      EXTENSIONS.has(entry.name.slice(entry.name.lastIndexOf("."))) &&
      !SKIP_FILE.test(entry.name)
    )
      yield full;
  }
}

export function scan({ root = ROOT, allowlist } = {}) {
  const allowed = new Map(
    (
      allowlist ??
      JSON.parse(
        readFileSync(
          join(root, "tooling/scripts/src/rtl-guard.allowlist.json"),
          "utf8",
        ),
      )
    ).map((e) => [`${e.file}\0${e.class}`, e]),
  );
  const used = new Set();
  const violations = [];
  for (const dir of SCAN_DIRS) {
    for (const file of walk(join(root, dir))) {
      const rel = relative(root, file).split(sep).join("/");
      readFileSync(file, "utf8")
        .split("\n")
        .forEach((line, i) => {
          for (const cls of findPhysicalClasses(line)) {
            const key = `${rel}\0${cls}`;
            if (allowed.has(key)) used.add(key);
            else violations.push({ file: rel, line: i + 1, class: cls });
          }
        });
    }
  }
  const stale = [...allowed.keys()]
    .filter((k) => !used.has(k))
    .map((k) => k.replace("\0", " :: "));
  return { violations, stale };
}

if (
  process.argv[1] &&
  fileURLToPath(import.meta.url) === resolve(process.argv[1])
) {
  const { violations, stale } = scan();
  for (const v of violations) {
    console.error(
      `${v.file}:${v.line}  physical-direction class "${v.class}" (use a logical utility or rtl:/ltr:, or allowlist it with a reason)`,
    );
  }
  for (const s of stale)
    console.error(`stale allowlist entry (no longer matches anything): ${s}`);
  if (violations.length || stale.length) process.exit(1);
  console.log("rtl-guard: ok");
}
