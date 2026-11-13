/**
 * WASIL internal registry builder (D25).
 *
 * Generates shadcn registry item JSONs under registry/dist/ from the LIVE
 * source files (inline `content` — the only portable mechanism; path-only
 * items resolve against the consumer cwd and silently no-op).
 *
 * Zero-drift contract: edit the component source, then run
 *   bun run registry:build
 * Never edit registry/dist/*.json by hand — output is regenerated.
 *
 * Consume from any project with the stock CLI (no server needed):
 *   bunx shadcn@latest add <path-to>/registry/dist/wasil-<name>.json
 */

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

interface CatalogEntry {
  name: string;
  file: string; // repo-root-relative source path (single source of truth)
  description: string;
  dependencies: string[]; // npm deps the consumer needs
  registryDependencies?: string[]; // shadcn item names resolved on the consumer side
  /** Passed through verbatim into the item JSON (kept for future fields). */
  docs?: string;
}

// Catalog: self-contained blocks carrying our provenance + RTL/reduced-motion
// adaptations. Keep it small and honest — only components reusable outside
// this repo's context belong here.
const CATALOG: CatalogEntry[] = [
  {
    name: "marquee",
    file: "src/components/ui/marquee.tsx",
    description:
      "WASIL marquee — vendored @magicui/marquee (MIT), pure CSS infinite ticker with RTL reverse contract and pauseOnHover.",
    dependencies: [],
    docs: "RTL: pass `reverse` in RTL containers (keyframes translateX physically). Reduced motion: consumer-owned — render a static fallback instead of the ticker.",
  },
  {
    name: "animated-grid-pattern",
    file: "src/components/ui/animated-grid-pattern.tsx",
    description:
      "WASIL animated-grid-pattern — vendored @magicui (MIT), framer-motion import (no motion/react dep), static-grid reduced-motion fallback, brand-colorable via text-* classes.",
    dependencies: ["framer-motion"],
    registryDependencies: ["utils"],
    docs: "Color via `text-primary` (fill/stroke inherit). Reduced motion renders only static grid lines.",
  },
  {
    name: "shimmer-button",
    file: "src/components/ui/shimmer-button.tsx",
    description:
      "WASIL shimmer-button — vendored @magicui (MIT), token colors (primary/primary-foreground + color-mix glows), hover-gated sweep (motion-law safe), keyframes shipped via --animate-* theme tokens (documented in source header).",
    dependencies: [],
    registryDependencies: ["utils"],
    docs: "Copy the shimmer-slide/spin-around @keyframes + the --animate-shimmer-slide/--animate-spin-around @theme tokens from globals.css (block marked 'Shimmer button') — the --animate-* theme namespace is required so the component's group-hover:animate-* variants compile. Sweep runs on hover only by design; pass shimmerColor/background to override tokens.",
  },
];

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function main(): void {
  const distDir = path.join(REPO_ROOT, "registry", "dist");
  mkdirSync(distDir, { recursive: true });

  const emitted: string[] = [];
  for (const entry of CATALOG) {
    const abs = path.join(REPO_ROOT, entry.file);
    const content = readFileSync(abs, "utf8");
    if (content.length < 1) throw new Error(`Empty source: ${entry.file}`);

    const item = {
      $schema: "https://ui.shadcn.com/schema/registry-item.json",
      name: `wasil-${entry.name}`,
      title: `Wasil ${entry.name.replace(/-/g, " ")}`,
      description: entry.description,
      type: "registry:component",
      ...(entry.registryDependencies ? { registryDependencies: entry.registryDependencies } : {}),
      ...(entry.dependencies.length ? { dependencies: entry.dependencies } : {}),
      ...(entry.docs ? { docs: entry.docs } : {}),
      files: [
        {
          path: entry.file,
          type: "registry:component",
          target: entry.file.replace(/^src\//, ""),
          content,
        },
      ],
    };

    const out = path.join(distDir, `wasil-${entry.name}.json`);
    writeFileSync(out, `${JSON.stringify(item, null, 2)}\n`);
    emitted.push(`${path.relative(REPO_ROOT, out)} (${content.length}b content)`);
  }

  console.log(`registry:build OK — ${emitted.length} items:`);
  for (const line of emitted) console.log(`  • ${line}`);
}

main();
