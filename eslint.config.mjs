import nextCoreWebVitals from "eslint-config-next/core-web-vitals";
import nextTypescript from "eslint-config-next/typescript";
import { dirname } from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const eslintConfig = [...nextCoreWebVitals, ...nextTypescript, {
  rules: {
    // TypeScript rules — ISSUE-032: zero explicit-any hits exist, so the rule
    // is ERROR everywhere (stricter than the staged server-only requirement);
    // tenant-security code (src/lib/server/**) stays load-bearing-typed.
    "@typescript-eslint/no-explicit-any": "error",
    "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
    "@typescript-eslint/no-non-null-assertion": "off",
    "@typescript-eslint/ban-ts-comment": "off",
    "@typescript-eslint/prefer-as-const": "off",
    "@typescript-eslint/no-unused-disable-directive": "off",

    // React rules
    // ISSUE-032: warn only — fix unambiguous deps arrays; judgement calls stay
    // visible until a dedicated pass (no mass refactors allowed in this issue).
    "react-hooks/exhaustive-deps": "warn",
    "react-hooks/purity": "off",
    "react/no-unescaped-entities": "off",
    "react/display-name": "off",
    "react/prop-types": "off",
    "react-compiler/react-compiler": "off",

    // Next.js rules
    "@next/next/no-img-element": "off",
    "@next/next/no-html-link-for-pages": "off",

    // General JavaScript rules
    "prefer-const": "off",
    "no-unused-vars": "off", // JS-side handled by @typescript-eslint/no-unused-vars above
    // ISSUE-032: warn (not error) until ISSUE-018 lands the structured logger.
    // Legitimate allowances (documented, not silenced): src/instrumentation.ts
    // boot logs, src/lib/server/** server-side operational logging, the
    // public widget script (public/widget.js runs in third-party pages), and
    // CLI/reporting scripts (scripts/*.ts whose console output IS the report:
    // seed, hqid, registry build, mission-reconcile).
    "no-console": "warn",
    "no-debugger": "off",
    "no-empty": "off",
    "no-irregular-whitespace": "off",
    "no-case-declarations": "off",
    "no-fallthrough": "off",
    "no-mixed-spaces-and-tabs": "off",
    "no-redeclare": "off",
    "no-undef": "off",
    "no-unreachable": "off",
    "no-useless-escape": "off",
  },
},
// ── Constitution A4 boundary gates (ISSUE-097 / D26) — automated enforcement ──
// Gate 1: z-ai-web-dev-sdk is server-only. Forbidden everywhere EXCEPT the
// server allowlist below (single current import site: src/lib/server/ai-provider.ts).
// AGENTS.md documented this law; this rule makes it machine-enforced (baseline
// verified clean before enabling at error level).
// ISSUE-107 P2-5: framer-motion joins the forbidden list — motion law
// (ISSUE-082) keeps it a marketing-only dependency (the hero owns the one
// authored motion moment; app surfaces animate with CSS/tokens). The
// marketing re-declaration block below re-permits framer-motion there while
// keeping the SDK restriction (keep both patterns in sync).
{
  files: ["**/*.{js,jsx,ts,tsx}"],
  rules: {
    "no-restricted-imports": ["error", {
      patterns: [
        {
          group: ["z-ai-web-dev-sdk", "z-ai-web-dev-sdk/**"],
          message:
            "Constitution A4 (ISSUE-097): z-ai-web-dev-sdk is server-only. Import it only from src/lib/server/** (currently src/lib/server/ai-provider.ts). Client bundles, tests (use tests/stubs/zai.ts via the vitest alias) and scripts must never pull the SDK directly.",
        },
        {
          group: ["framer-motion", "framer-motion/**"],
          message:
            "Motion law (ISSUE-082 / ISSUE-107 P2-5): framer-motion is allowed only under src/components/marketing/** — app surfaces animate with CSS and tokens.",
        },
      ],
    }],
  },
},
{
  // Server-side allowlist — must come AFTER the forbid block above (flat-config
  // last-match-wins per rule). tests/** is allowed so the stub can be aliased.
  files: ["src/lib/server/**", "tests/**"],
  rules: {
    "no-restricted-imports": "off",
  },
},
{
  // Marketing framer-motion allowlist (ISSUE-107 P2-5) — re-declares the SDK
  // restriction WITHOUT framer-motion so marketing keeps its motion library
  // while staying SDK-free. Keep the SDK pattern in sync with Gate 1 above.
  files: ["src/components/marketing/**"],
  rules: {
    "no-restricted-imports": ["error", {
      patterns: [{
        group: ["z-ai-web-dev-sdk", "z-ai-web-dev-sdk/**"],
        message:
          "Constitution A4 (ISSUE-097): z-ai-web-dev-sdk is server-only — also inside marketing components.",
      }],
    }],
  },
},
// Gate 2: gateway law — browser-reachable code must use same-origin relative
// paths. Absolute URLs carrying localhost/loopback hosts or explicit ports are
// how agents historically hardcode :3000 and break the Caddy gateway
// (XTransformPort contract). Server contexts below are exempt: they build
// absolute URLs from request origin / env by design (D19 fallbacks in
// config.ts, auth.ts). Baseline verified clean before enabling at error level.
// ISSUE-107 P2-5: two audited-clean state locks ride the same rule block —
// (a) the RTL law (ISSUE-045): physical horizontal padding/margin utilities
// break RTL, logical ps/pe/ms/me are the law. Radix data-[side] positioning
// uses the left-*/right-* family, a different utility set that stays allowed.
// (b) the type-scale law (A16): micro type goes through the declared
// --text-3xs/--text-2xs tokens, never ad-hoc text-[10px]/text-[11px].
// The vendored kit (src/components/ui/**) is exempt from both: registry
// updates are vetted separately (D24), never hand-edited. Baseline for both
// was verified clean (the three mission-widget stragglers were migrated to
// text-2xs in the same change).
{
  files: ["src/**/*.{js,jsx,ts,tsx}", "public/**/*.js"],
  ignores: ["src/lib/server/**", "src/app/api/**", "src/instrumentation.ts", "src/middleware.ts", "src/components/ui/**"],
  rules: {
    "no-restricted-syntax": ["error", {
      selector: "Literal[value=/^https?:\\/\\/[^\\/\\s]*(localhost|127\\.0\\.0\\.1|0\\.0\\.0\\.0|:\\d{2,5})/i]",
      message:
        "Constitution A4 / AGENTS.md gateway law (ISSUE-097): client code must fetch same-origin relative paths only — never absolute localhost/ported URLs (the single exposed port is reached via the gateway, not the origin). Server contexts (src/lib/server, src/app/api, middleware, instrumentation) are exempt.",
    }, {
      selector: "Literal[value=/\\b(pl|pr|ml|mr)-\\d/]",
      message:
        "RTL styling law (ISSUE-045 / ISSUE-107 P2-5): physical pl/pr/ml/mr break RTL layout — use the logical ps/pe/ms/me utilities.",
    }, {
      selector: "Literal[value=/text-\\[1[01]px\\]/]",
      message:
        "Type-scale law (ISSUE-107 A16/P2-5): use the declared text-3xs/text-2xs tokens instead of ad-hoc text-[10px]/text-[11px].",
    }],
  },
},
{
  ignores: ["node_modules/**", ".next/**", "out/**", "build/**", "next-env.d.ts", "examples/**", "skills", ".githooks/**", "tool-results/**"]
}];

export default eslintConfig;
