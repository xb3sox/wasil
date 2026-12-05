import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";

import { buildWorker } from "../../build";

const outdir = mkdtempSync(path.join(tmpdir(), "wasil-worker-build-"));

afterAll(() => {
  rmSync(outdir, { recursive: true, force: true });
});

describe("worker build", () => {
  it("bundles the workspace sources into plain JS that needs no tsx", async () => {
    await buildWorker({ outdir });

    const bundle = readFileSync(path.join(outdir, "cli.js"), "utf8");
    // Workspace packages export raw .ts: they must be inlined, not imported.
    expect(bundle).not.toMatch(/from\s*["']@workspace\//);
    expect(bundle).not.toMatch(/import\(["']@workspace\//);
    expect(bundle).not.toMatch(/["']tsx["']/);
    // The production-config guard still runs first.
    expect(bundle).toContain("wasil-worker");
    // The PDF parser loads its worker thread file next to the bundle.
    expect(existsSync(path.join(outdir, "pdf-parse-worker.mjs"))).toBe(true);
  }, 120_000);
});
