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

// Deliberately simple scanner. A candidate token is only checked when it contains none of
// [ ] \ " ' ` : anything touching an arbitrary value/variant bracket or an escape is skipped.
// That is a false negative by design (e.g. `data-[side=left]:pl-4` is not seen); we never
// try to parse brackets or quotes, so the guard cannot report a false positive from them.
const SPLIT = /[\s,;=<>{}()]+/;
const EDGE = /^["'`]+|["'`]+$/g;
const UNPARSEABLE = /[[\]\\"'`]/;

/** Returns the physical-direction class tokens found in a line (full token, variants included). */
export function findPhysicalClasses(line) {
  const hits = [];
  if (/^\s*@utility\s/.test(line)) return hits; // utility definitions, not usages
  for (const raw of line.split(SPLIT)) {
    const token = raw.replace(EDGE, "");
    if (!token || UNPARSEABLE.test(token)) continue;
    const parts = token.split(":");
    const base = parts
      .pop()
      .replace(/^[!-]+/, "")
      .replace(/!$/, "");
    if (parts.some((v) => v === "rtl" || v === "ltr")) continue; // already direction-aware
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
