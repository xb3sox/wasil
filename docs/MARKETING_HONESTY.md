# Marketing honesty

Public pages state only what the product does today. Each claim has evidence
in the repository: code that implements it and, where one exists, a test.
No compliance names (PDPL, ZATCA, SOC 2, ISO) or certification badges until a
claim flag backs them (#112) and the owner has approved the evidence.

## Security page (`/security`, #120)

Source of truth: `apps/web/src/modules/marketing/security/controls.ts`. The
evidence below is internal and never rendered. `controls.test.ts` fails if a
control is missing here, if a listed path does not exist, or if the page copy
uses compliance wording.

| Control     | Public claim (en)                                        | Evidence                                                                                                                                                | Reviewed by |
| ----------- | -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- |
| `isolation` | One workspace's data can't be opened from another        | `packages/api/src/middleware.ts` (`enforceMembership`), `packages/api/src/test/security-isolation.test.ts`                                              | pending     |
| `roles`     | Member, admin and owner roles with different permissions | `packages/auth/src/rbac/roles.ts`, `packages/auth/src/rbac/test/roles.test.ts`                                                                          | pending     |
| `twoFactor` | Users can turn on two-factor sign-in (authenticator app) | `packages/auth/src/server.ts` (`twoFactor()`), `apps/web/e2e/specs/auth.fields.spec.ts`                                                                 | pending     |
| `audit`     | Sensitive workspace actions are written to an audit log  | `packages/api/src/modules/audit/service.ts`, `packages/db/src/schema/operations.ts` (`audit_event`), `packages/api/src/test/inbox-module.test.ts`       | pending     |
| `export`    | Conversations can be exported as JSON or CSV             | `packages/api/src/modules/inbox/export-format.ts`, `packages/api/src/modules/inbox/export-format.test.ts`, `packages/api/src/test/inbox-module.test.ts` | pending     |
| `deletion`  | Users can delete their account; sources can be removed   | `packages/auth/src/server.ts` (`deleteUser`), `packages/auth/src/hooks/user/delete.ts`, `packages/api/src/modules/knowledge/router.ts` (delete source)  | pending     |
| `secrets`   | API keys given to agent tools are stored encrypted       | `packages/api/src/modules/tools/secrets-vault.ts` (AES-256-GCM), `packages/api/src/test/phase-2-slice-3b.test.ts`                                       | pending     |

Not claimed (no evidence yet): encryption of all data at rest, data residency,
penetration tests, uptime SLAs, any certification.

## Sub-processors

The `/security` sub-processor section reads `SUB_PROCESSORS` in the same
config file. It is empty until legal approves the list; the page shows a
placeholder and links to the draft `legal/sub-processors` page.
