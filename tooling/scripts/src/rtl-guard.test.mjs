import assert from "node:assert/strict";
import { test } from "node:test";

import { findPhysicalClasses, scan } from "./rtl-guard.mjs";

const hits = (line) => findPhysicalClasses(line);

await test("catches physical-direction utilities, with simple variants and modifiers", () => {
  assert.deepEqual(hits('className="pl-4"'), ["pl-4"]);
  assert.deepEqual(hits('cn("flex md:mr-2", cond && "-ml-1")'), [
    "md:mr-2",
    "-ml-1",
  ]);
  assert.deepEqual(hits('"hover:mr-2 text-left sm:text-right"'), [
    "hover:mr-2",
    "text-left",
    "sm:text-right",
  ]);
  assert.deepEqual(hits('"border-l-2 rounded-r-md absolute right-0"'), [
    "border-l-2",
    "rounded-r-md",
    "right-0",
  ]);
  assert.deepEqual(hits('"-translate-x-1/2 left-1/2"'), [
    "-translate-x-1/2",
    "left-1/2",
  ]);
});

await test("ignores logical utilities and unrelated words", () => {
  for (const line of [
    '"ps-4 pe-2 ms-auto me-1 text-start text-end border-s rounded-e start-0 end-3"',
    '"translate-y-1 translate-x-0 space-x-2 inset-x-0 apply"',
    "@apply px-2 py-1;",
    'const x = "apply translate left right pledge plural"',
    "// the left-hand side, right-to-left text",
  ]) {
    assert.deepEqual(hits(line), [], line);
  }
});

await test("ignores rtl:/ltr: variants and @utility definitions", () => {
  assert.deepEqual(hits('"rtl:translate-x-1/2 ltr:ml-2"'), []);
  assert.deepEqual(hits("@utility slide-in-from-left {"), []);
});

await test("skips any token touching a bracket or an escape (false negative by design)", () => {
  for (const line of [
    '"[button,a]:pl-4"',
    '"[&>svg]:pl-2 data-[x=y]:ml-auto has-[>a]:pr-2"',
    '"data-[side=left]:slide-in-from-right-2 p-[3px] ml-[-0.25rem]"',
    '["pl-4", "mr-2"]',
    `"[&[data-label='[']]:pl-4"`,
    String.raw`"[&[data-label='can\'t']]:pl-4"`,
    String.raw`"[&[data-label=':rtl:']]:pl-4"`,
    String.raw`const cls = "[&[data-label=\"]:pl-4\"]]:ps-4";`,
    String.raw`const cls = "[&[data-label=\"first\\\"]:pl-4\"]]:ps-4"`,
    String.raw`"before:content-['a\'b'] ps-4"`,
    String.raw`"pl-4\n"`,
  ]) {
    assert.deepEqual(hits(line), [], line);
  }
});

await test("allowlist silences matching entries and reports stale ones", () => {
  const { violations } = scan({ allowlist: [] });
  assert.ok(
    violations.length > 0,
    "empty allowlist must surface the intentional exceptions",
  );
  const allowlist = violations.map((v) => ({
    file: v.file,
    class: v.class,
    reason: "test",
  }));
  allowlist.push({ file: "nowhere.tsx", class: "pl-4", reason: "stale" });
  const result = scan({ allowlist });
  assert.deepEqual(result.violations, []);
  assert.deepEqual(result.stale, ["nowhere.tsx :: pl-4"]);
});
