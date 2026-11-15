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
{
  files: ["**/*.{js,jsx,ts,tsx}"],
  rules: {
    "no-restricted-imports": ["error", {
      patterns: [{
        group: ["z-ai-web-dev-sdk", "z-ai-web-dev-sdk/**"],
        message:
          "Constitution A4 (ISSUE-097): z-ai-web-dev-sdk is server-only. Import it only from src/lib/server/** (currently src/lib/server/ai-provider.ts). Client bundles, tests (use tests/stubs/zai.ts via the vitest alias) and scripts must never pull the SDK directly.",
      }],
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
// Gate 2: gateway law — browser-reachable code must use same-origin relative
// paths. Absolute URLs carrying localhost/loopback hosts or explicit ports are
// how agents historically hardcode :3000 and break the Caddy gateway
// (XTransformPort contract). Server contexts below are exempt: they build
// absolute URLs from request origin / env by design (D19 fallbacks in
// config.ts, auth.ts). Baseline verified clean before enabling at error level.
{
  files: ["src/**/*.{js,jsx,ts,tsx}", "public/**/*.js"],
  ignores: ["src/lib/server/**", "src/app/api/**", "src/instrumentation.ts", "src/middleware.ts"],
  rules: {
    "no-restricted-syntax": ["error", {
      selector: "Literal[value=/^https?:\\/\\/[^\\/\\s]*(localhost|127\\.0\\.0\\.1|0\\.0\\.0\\.0|:\\d{2,5})/i]",
      message:
        "Constitution A4 / AGENTS.md gateway law (ISSUE-097): client code must fetch same-origin relative paths only — never absolute localhost/ported URLs (the single exposed port is reached via the gateway, not the origin). Server contexts (src/lib/server, src/app/api, middleware, instrumentation) are exempt.",
    }],
  },
},
{
  ignores: ["node_modules/**", ".next/**", "out/**", "build/**", "next-env.d.ts", "examples/**", "skills", ".githooks/**", "tool-results/**"]
}];

export default eslintConfig;
