/**
 * Security controls shown on /security (#120). Only controls the product has
 * today; `evidence` lists the code and tests that back each one. Evidence is
 * internal: it is never rendered. The same table lives in
 * `docs/MARKETING_HONESTY.md`, and a test keeps the two in step and checks
 * every path exists. No compliance names or certification badges.
 */
export interface SecurityControl {
  key: string;
  /** At least one path, relative to the repository root. */
  evidence: readonly [string, ...string[]];
}

export const SECURITY_CONTROLS = [
  {
    key: "isolation",
    evidence: [
      "packages/api/src/middleware.ts",
      "packages/api/src/test/security-isolation.test.ts",
    ],
  },
  {
    key: "roles",
    evidence: [
      "packages/auth/src/rbac/roles.ts",
      "packages/auth/src/rbac/test/roles.test.ts",
    ],
  },
  {
    key: "twoFactor",
    evidence: [
      "packages/auth/src/server.ts",
      "apps/web/e2e/specs/auth.fields.spec.ts",
    ],
  },
  {
    key: "audit",
    evidence: [
      "packages/api/src/modules/audit/service.ts",
      "packages/db/src/schema/operations.ts",
      "packages/api/src/test/inbox-module.test.ts",
    ],
  },
  {
    key: "export",
    evidence: [
      "packages/api/src/modules/inbox/export-format.ts",
      "packages/api/src/modules/inbox/export-format.test.ts",
      "packages/api/src/test/inbox-module.test.ts",
    ],
  },
  {
    key: "deletion",
    evidence: [
      "packages/auth/src/server.ts",
      "packages/auth/src/hooks/user/delete.ts",
      "packages/api/src/modules/knowledge/router.ts",
    ],
  },
  {
    key: "secrets",
    evidence: [
      "packages/api/src/modules/tools/secrets-vault.ts",
      "packages/api/src/test/phase-2-slice-3b.test.ts",
    ],
  },
] as const satisfies readonly SecurityControl[];

export interface SubProcessor {
  name: string;
  purpose: { ar: string; en: string };
  location: string;
}

/**
 * Third parties that process customer data. Empty until legal approves the
 * list (see the draft `legal/sub-processors` page); the page shows a
 * placeholder meanwhile.
 */
export const SUB_PROCESSORS: readonly SubProcessor[] = [];
