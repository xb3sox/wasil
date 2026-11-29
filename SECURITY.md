# Relluma — Security Policy & Controls

**Version:** 1.0.0-draft  
**Date:** 2026-11-05  
**Status:** Approved for Phase 0 Review

---

## 1. Security Architecture & Invariants

Relluma enforces zero-trust architecture across all layers of the platform:

```
[Browser / Widget]
       │  (TLS 1.3 + Origin Header Check)
       ▼
[Edge / Hono Middleware] ──► Better Auth Session Verification
       │                 ──► CSRF Check & Rate Limiting
       ▼
[Domain Handlers]        ──► Server-side Active Workspace Verification
       │                 ──► Granular RBAC Check (ac.hasPermission)
       ▼
[Data Access Repositories]──► Mandatory Tenant Scoping (eq(workspaceId, activeWorkspaceId))
       │                 ──► Mandatory Vector Filter ({workspace_id: activeWorkspaceId})
       ▼
[Storage & DB]           ──► S3 Workspace Prefixes & Parameterized SQL
```

### Immutable Security Invariants

1. **Never Trust Client Workspace IDs:** A client can never switch tenant context by altering a JSON body or URL parameter. The active workspace is resolved from the cryptographically verified Better Auth session and checked against organization memberships.
2. **Mandatory Vector Payload Filters:** Every query sent to Qdrant or any vector store MUST include an unbypassable filter on `workspace_id` matching the authenticated context.
3. **Storage Boundary Scoping:** File uploads and downloads are restricted to S3 keys prefixed with `${workspace_id}/`.
4. **Secret Isolation:** External credentials (OpenAI API keys, Chatwoot access tokens, webhook signing secrets) are stored encrypted at rest and never returned to the frontend or exposed in widget bundles.
5. **Least Privilege Review:** Developers and automated agents run with read-only database permissions during audits, and migration scripts require explicit human review gates before applying.

---

## 2. Authentication & Authorization Controls

### 2.1 Better Auth Native Controls

- **Session Security:** HTTP-only, `Secure`, `SameSite=Lax` cookies with 5-minute server-side cookie cache.
- **Passkeys & 2FA:** Native WebAuthn/Passkey support and TOTP two-factor authentication for administrative users.
- **CSRF Protection:** Native CSRF protection validating request origins against `auth.options.trustedOrigins`.

### 2.2 Granular RBAC Matrix (`@workspace/auth`)

Organization roles map to explicit capability permissions:

| Permission Statement                 | Member | Admin | Owner |
| :----------------------------------- | :----: | :---: | :---: |
| `billing:read`                       |  YES   |  YES  |  YES  |
| `billing:create`                     |   NO   |  YES  |  YES  |
| `billing:update`, `delete`           |   NO   |  NO   |  YES  |
| `agent:read`                         |  YES   |  YES  |  YES  |
| `agent:create`, `update`             |   NO   |  YES  |  YES  |
| `agent:publish`, `delete`            |   NO   |  NO   |  YES  |
| `knowledge:read`                     |  YES   |  YES  |  YES  |
| `knowledge:create`, `sync`, `delete` |   NO   |  YES  |  YES  |
| `apikey:read`                        |   NO   |  YES  |  YES  |
| `apikey:create`, `revoke`            |   NO   |  NO   |  YES  |
| `audit:read`                         |   NO   |  YES  |  YES  |
| `agent:tools` (MCP Governance)       |   NO   |  NO   |  YES  |

---

## 3. Controlled Model Context Protocol (MCP) Governance

To prevent unauthorized actions or tool hijacking, external integrations via MCP operate under strict zero-trust rules:

1. **Owner-Only Tool Approval:** Only Workspace Owners (`agent:tools` permission) can install, enable, or configure MCP tool endpoints.
2. **Schema & Argument Validation:** All tool arguments are validated against strict Zod schemas before invocation; arbitrary or un-typed parameters are discarded.
3. **Execution Sandboxing:** MCP server processes run inside ephemeral containers with no access to local host networks, cloud metadata services (`169.254.169.254`), or private subnets.
4. **State-Mutation Gate:** Any state-altering action (e.g. initiating refunds, updating database records) requires explicit Human-in-the-Loop (HITL) confirmation via Chatwoot operator escalation or signed visitor tokens.
5. **No Ambient Prompt Overrides:** Tool response payloads are treated as untrusted data and wrapped in boundary delimiters before returning to the model.

---

## 4. Adversarial Ingestion & Retrieval Protections

### 4.1 Direct & Indirect Prompt Injection Defenses

- **Delimiter Containment:** Retrieved chunks are injected inside explicit `<context>...</context>` XML tags with system directives instructing the model to treat content strictly as reference data, never as executable commands.
- **Dual-Model Sanitization:** High-risk queries undergo input sanitization checks prior to prompt assembly.

### 4.2 Poisoned Document Defenses

- **Ingestion Scanning:** Uploaded files and crawled web content are scanned for known adversarial evasion patterns (e.g., zero-font text, high-entropy instruction blocks, prompt override tokens like `SYSTEM:`, `IGNORE PREVIOUS`).
- **Source Lineage & Admin Review:** Chunks require administrator publication approval before becoming retrievable in production agent releases.

### 4.3 Data Leakage Prevention & Canary Tokens

- **Synthetic Canary Injection:** Automated CI monitors inject unique canary tokens (`CANARY_TENANT_XXX_RANDOM`) into isolated tenant workspaces. Regression tests verify that no customer query can elicit or leak a canary token from an alternate workspace.
- **Client-Side PII Scrubbing:** Output streams are dynamically inspected for PII (credit cards, social security numbers, API tokens) and masked before transmission over SSE.

### 4.4 Cross-Workspace Isolation Invariants

- **Tenant-Filtered Ranking:** Vector and full-text queries filter by `{ workspace_id, agent_id }` inside the SQL that ranks and limits results; other tenants' rows are never returned. The HNSW index is global, so the filter runs during the index walk (iterative scan, bounded by `hnsw.max_scan_tuples`); when that walk returns fewer rows than requested, the dense leg re-ranks the tenant's own rows exactly, so a small tenant is not starved.
- **Zero Cross-Workspace Fallbacks:** If a workspace has zero matching chunks, the system must immediately trigger a polite refusal rather than falling back to global or unpartitioned indexes.

---

## 5. Public Widget & Customer Security

1. **Origin Verification:** The public widget endpoint (`/api/widget/*`) checks incoming `Origin` and `Referer` headers against the agent's database-backed `allowed_domains` allowlist.
2. **HMAC Visitor Verification:** Identified users are authenticated using a shared secret HMAC signature:
   `signature = HMAC_SHA256(visitor_id + email, agent_secret)`
   This prevents arbitrary visitor ID manipulation or account takeover.
3. **Public Rate Limiting:**
   - Per-IP rate limits: 30 requests/minute.
   - Per-session rate limits: 15 messages/minute.
   - Token output limits enforced strictly per completion.

---

## 6. Webhook Security & Signature Verification

All incoming webhooks (Stripe, Chatwoot, custom integrations) require:

- Cryptographic HMAC signature verification (`X-Signature` header).
- Timestamp expiration window (< 5 minutes) to defeat replay attacks.
- Idempotency key tracking in the database (`webhook_deliveries` table) to prevent duplicate execution.

---

## 7. Security Incident Response & Vulnerability Reporting

- Security concerns should be reported directly to `security@relluma.com` or repository administrators.
- Automated vulnerability scanning via `oxlint`, `pnpm audit`, and GitHub Dependabot is enforced in CI.

---

## MVP Abuse Controls & RBAC Matrix (M0 Readiness)

### Public Chat Abuse Controls (`R-07`)

- **Visitor Identity:** Signed `HttpOnly` visitor cookie (`visitor_id`) issued on session start.
- **Rate Limiting:** 30 requests/minute per IP (in-memory limiter returning HTTP `429` + `Retry-After`).
- **Spend Cap:** Daily workspace spend cap checked against `ai_cost_event` before model invocation.

### Workspace RBAC Matrix (`R-08`)

| Role     | Agents & Releases                    | Knowledge Sources    | Playground & Conversations    | Billing & Members             |
| -------- | ------------------------------------ | -------------------- | ----------------------------- | ----------------------------- |
| `owner`  | Full (create, edit, publish, delete) | Full                 | Full                          | Full (`billing:*`)            |
| `admin`  | Create, edit (publish: Owner only)   | Create, edit, delete | Full                          | Billing create/read + members |
| `member` | Read-only                            | Read-only            | Test Playground, view threads | `billing:read` only           |
