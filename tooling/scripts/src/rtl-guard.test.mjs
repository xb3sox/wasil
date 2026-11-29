import assert from "node:assert/strict";
import { test } from "node:test";

import { findPhysicalClasses, scan } from "./rtl-guard.mjs";

const hits = (line) => findPhysicalClasses(line);

test("catches physical-direction utilities, with variants and modifiers", () => {
  assert.deepEqual(hits('className="pl-4"'), ["pl-4"]);
  assert.deepEqual(hits('cn("flex md:mr-2", cond && "-ml-1")'), [
    "md:mr-2",
    "-ml-1",
  ]);
  assert.deepEqual(hits('"text-left sm:text-right"'), [
    "text-left",
    "sm:text-right",
  ]);
  assert.deepEqual(hits('"border-l-2 rounded-r-md absolute right-0"'), [
    "border-l-2",
    "rounded-r-md",
    "right-0",
  ]);
  assert.deepEqual(hits('"[&>svg]:pl-2 data-[x=y]:ml-auto"'), [
    "[&>svg]:pl-2",
    "data-[x=y]:ml-auto",
  ]);
  assert.deepEqual(hits('"data-[side=left]:slide-in-from-right-2"'), [
    "data-[side=left]:slide-in-from-right-2",
  ]);
  assert.deepEqual(hits('"-translate-x-1/2 left-1/2"'), [
    "-translate-x-1/2",
    "left-1/2",
  ]);
});

test("handles quotes inside arbitrary variants/values", () => {
  assert.deepEqual(hits(String.raw`"[&[data-state='open']]:pl-4"`), [
    "[&[data-state='open']]:pl-4",
  ]);
  assert.deepEqual(hits(String.raw`"before:content-['right-0'] pl-2"`), [
    "pl-2",
  ]);
});

test("does not treat JS array brackets or quoted brackets as arbitrary-value brackets", () => {
  assert.deepEqual(hits('className={cn(["pl-4", "mr-2"])}'), ["pl-4", "mr-2"]);
  assert.deepEqual(hits(String.raw`"[&[data-label='[']]:pl-4"`), [
    "[&[data-label='[']]:pl-4",
  ]);
});

test("handles selector variants, escaped quotes and rtl-looking selector values", () => {
  assert.deepEqual(hits('"[button,a]:pl-4"'), ["[button,a]:pl-4"]);
  assert.deepEqual(hits(String.raw`"[&[data-label='can\'t']]:pl-4"`), [
    String.raw`[&[data-label='can\'t']]:pl-4`,
  ]);
  assert.deepEqual(hits(String.raw`"before:content-['a\'b'] pl-4"`), ["pl-4"]);
  assert.deepEqual(hits(String.raw`"[&[data-label=':rtl:']]:pl-4"`), [
    String.raw`[&[data-label=':rtl:']]:pl-4`,
  ]);
});

test("JS-escaped quotes inside an arbitrary variant do not end the bracket", () => {
  assert.deepEqual(
    hits(String.raw`const cls = "[&[data-label=\"]:pl-4\"]]:ps-4";`),
    [],
  );
});

test("ignores logical utilities and unrelated words", () => {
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

test("ignores rtl:/ltr: variants and @utility definitions", () => {
  assert.deepEqual(hits('"rtl:translate-x-1/2 ltr:ml-2"'), []);
  assert.deepEqual(hits("@utility slide-in-from-left {"), []);
});

test("allowlist silences matching entries and reports stale ones", () => {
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
