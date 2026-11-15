/* eslint-disable no-console -- CLI script: stdout/stderr IS the output channel */
/**
 * ISSUE-100 done-when #5: line-by-line master-index vs folder verification.
 * Legal: multiple same-number files WITHIN one folder (supplementary closure
 * records). Illegal: one number across MORE THAN ONE folder.
 */
import { readdirSync, existsSync } from "node:fs";
const ROOT = process.cwd();
const FOLDERS = ["open", "in-progress", "closed"] as const;

const idFolders = new Map<string, Set<string>>();
const fileForId = new Map<string, string[]>();
let fileCount = 0;
for (const f of FOLDERS) {
  for (const file of readdirSync(`${ROOT}/issues/${f}`)) {
    const m = /^(\d{3})-.*\.md$/.exec(file);
    if (!m) continue;
    fileCount++;
    const id = `ISSUE-${m[1]}`;
    if (!idFolders.has(id)) { idFolders.set(id, new Set()); fileForId.set(id, []); }
    idFolders.get(id)!.add(f);
    fileForId.get(id)!.push(`${f}/${file}`);
  }
}

let fails = 0;
// 1. cross-folder duplicates
for (const [id, fs] of idFolders) {
  if (fs.size > 1) { console.log(`FAIL: ${id} spans folders: ${[...fs].join(" + ")}`); fails++; }
}

// 2. index rows vs disk
const readme = await Bun.file(`${ROOT}/issues/README.md`).text();
const rows = [...readme.matchAll(/^\| (ISSUE-\d+) \| (open|in-progress|closed) \| ([\w.-]+\.md) \|/gm)];
const indexed = new Set<string>();
for (const [, id, folder, file] of rows) {
  indexed.add(id);
  const real = idFolders.get(id);
  if (!real || !real.has(folder)) {
    console.log(`FAIL: ${id} index says ${folder}, disk has: ${fileForId.get(id)?.join(", ") ?? "NOTHING"}`);
    fails++;
    continue;
  }
  if (!existsSync(`${ROOT}/issues/${folder}/${file}`)) {
    console.log(`FAIL: ${id} indexed file missing on disk: ${folder}/${file}`);
    fails++;
  }
}

// 3. every on-disk ID has an index row
for (const [id] of idFolders) {
  if (!indexed.has(id)) { console.log(`FAIL: ${id} on disk (${[...fileForId.get(id)!]}), no index row`); fails++; }
}

// 4. no duplicate index rows
const rowIds = rows.map((r) => r[1]);
const dupRows = rowIds.filter((id, i) => rowIds.indexOf(id) !== i);
if (dupRows.length) { console.log(`FAIL: duplicate index rows: ${[...new Set(dupRows)].join(", ")}`); fails++; }

// 5. next-free-ID
const nextFree = parseInt(/Next free ID: `ISSUE-(\d+)`/.exec(readme)![1]);
const maxUsed = Math.max(...[...idFolders.keys()].map((k) => parseInt(k.replace("ISSUE-", ""))));
if (nextFree !== maxUsed + 1) { console.log(`FAIL: next free ID ${nextFree}, max used ${maxUsed}`); fails++; }

console.log(`files: ${fileCount}, unique IDs: ${idFolders.size}, index rows: ${rows.length}, next-free: ISSUE-${nextFree}`);
console.log(fails === 0 ? "INDEX VERIFICATION: PASS" : `INDEX VERIFICATION: ${fails} FAILURES`);
process.exit(fails === 0 ? 0 : 1);
