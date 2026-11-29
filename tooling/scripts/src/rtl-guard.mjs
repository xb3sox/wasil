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

/** Splits `a:b:[&>x]:cls` on top-level colons and returns the utility without variants/important/negative. */
function baseUtility(token) {
  let depth = 0;
  let start = 0;
  let quote = "";
  for (let i = 0; i < token.length; i++) {
    const c = token[i];
    if (quote) {
      if (c === quote) quote = "";
    } else if (depth > 0 && (c === "'" || c === '"')) quote = c;
    else if (c === "[" || c === "(") depth++;
    else if (c === "]" || c === ")") depth--;
    else if (c === ":" && depth === 0) start = i + 1;
  }
  return token
    .slice(start)
    .replace(/^[!-]+/, "")
    .replace(/!$/, "");
}

/** Splits a line into class-like tokens; quotes/spaces inside [...] (arbitrary values/variants) stay in the token. */
export function tokenize(line) {
  const tokens = [];
  let cur = "";
  let depth = 0;
  let quote = "";
  const chars = [...line];
  for (const [i, c] of chars.entries()) {
    if (depth > 0) {
      // inside an arbitrary value/variant: quoted text (and any brackets in it) is opaque
      if (quote) {
        if (c === quote) quote = "";
      } else if (c === "'" || c === '"') quote = c;
      else if (c === "[") depth++;
      else if (c === "]") depth--;
      cur += c;
    } else if (
      c === "[" &&
      (/[-:]$/.test(cur) || (cur === "" && /[&@*-]/.test(chars[i + 1] ?? "")))
    ) {
      // a bracket opens an arbitrary value/variant only after a utility prefix or as `[&...]`/`[@...]`;
      // a bare `["a", "b"]` array literal is not one
      depth = 1;
      cur += c;
    } else if (/[\s"'`,;]/.test(c)) {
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
    if (/(^|:)(?:rtl|ltr):/.test(token)) continue; // already direction-aware
    if (PHYSICAL.some((re) => re.test(baseUtility(token)))) hits.push(token);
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
