---
name: "SSRF blocklist bypass via IPv4-mapped IPv6 hex literals in webhook URLs"
id: "ISSUE-039"
labels: ["epic:security", "agent-ready", "production-grade", "priority:high"]
depends_on: []
assignees: []
milestone: "v1.0-readiness"
---

# ISSUE-039 — SSRF blocklist bypass via IPv4-mapped IPv6 hex literals

## Overview
Discovered by the ISSUE-031 regression suite. The synchronous SSRF gate for
USER-REGISTERED webhook endpoint URLs (`assertSafeWebhookUrl`,
src/lib/server/ingest.ts:227-248) intends to reject IPv4-mapped IPv6
(ingest.ts:196-197 maps `::ffff:a.b.c.d` to the dotted-quad check), but
WHATWG URL canonicalization defeats it: `new URL("http://[::ffff:10.0.0.1]/")`
yields hostname `[::ffff:a00:1]` (hex-compressed, brackets kept). After the
bracket strip, `isIP("::ffff:a00:1") === 6` and `isPrivateIp` returns **false**
— the mapped-IPv4 regex only matches the dotted-quad form — so the URL is
accepted and the SERVER later dereferences it (integrations.ts delivery path
does no IP re-check).

## Current State & Identified Gap
- Verified in-repo (Node/undici URL parser): hostname `[::ffff:a00:1]`;
  `isPrivateIp("::ffff:a00:1")` → false → gate passes.
- Consequence: an ADMIN-privileged user (webhooks are ADMIN-gated) can
  register `http://[::ffff:169.254.169.254]/…` or `::ffff:10.0.0.1` style
  endpoints and pivot the server-side delivery into the internal network —
  exactly the threat ingest.ts:213-218 documents as the reason for the gate.
- Pinned as a KNOWN GAP (`it.todo`) in tests/integration/ssrf.test.ts —
  deliberately not asserted as desired behavior.

## Target Files & Path Scope
**Create:** —
**Modify:** `src/lib/server/ingest.ts` (isPrivateIp / assertSafeWebhookUrl
normalization only) · `tests/integration/ssrf.test.ts` (move the todo case
into the "rejects" test + add dotted/hex/compat variants).
**Do Not Modify:** integrations.ts delivery path (out of scope here —
delivery-time re-check belongs to the ISSUE-017 multi-instance/state audit),
crawler `assertPublicHop` (already re-validates per hop; align its semantics
if trivially reusable), webhook route handlers.

## Detailed Technical Requirements
1. Normalize before the private-range check: if an IPv6 literal (after
   bracket strip) matches `^::ffff:` (case-insensitive), convert the low 32
   bits to a dotted-quad and recurse into the IPv4 branch; ALSO reject the
   IPv4-compatible forms `::a.b.c.d` / `::a00:1` style addresses.
2. Stay pure/synchronous, no DNS — this is the registration-time baseline
   gate; per-hop fetch validation remains the durable defense.
3. Cover in tests (tests/integration/ssrf.test.ts): `http://[::ffff:10.0.0.1]/`,
   `http://[::FFFF:169.254.169.254]/` (uppercase), `http://[::ffff:a00:1]/`
   (hex input), `http://[0:0:0:0:0:ffff:10.0.0.1]/` (expanded form).
4. Public IPv6 must keep working: `http://[2606:4700::1111]/` stays allowed.

## Implementation Constraints
- Keep the fix inside ingest.ts helpers; no new dependencies.
- Fail closed: unknown/unparseable address families keep rejecting.
- Do not loosen any existing BLOCKED_HOST_PATTERNS entry.

## Agent Self-Verification Commands
```bash
bun run test                    # ssrf.test.ts now rejects the mapped forms
bun run lint && bun run typecheck
git diff --stat                 # src/ limited to src/lib/server/ingest.ts
```

## Acceptance Criteria
- [ ] All four mapped-form URLs in Requirement 3 are rejected with
      HttpError 400 VALIDATION; public IPv6/IPv4 URLs still pass.
- [ ] tests/integration/ssrf.test.ts "rejects" suite green (todo removed).
- [ ] Full suite green; lint/typecheck exit 0; src/ diff limited to ingest.ts.

## Context & Hints for AI Agents
- Root cause: `new URL().hostname` canonicalizes embedded IPv4 to hex and
  keeps brackets for IPv6 — always bracket-strip + lowercase + expand
  `::ffff:` before the family check.
- The delivery path (integrations.ts:115) performs no IP re-check by design
  (documented tradeoff); closing THIS registration gate is the scoped fix.
- Related: ISSUE-031 (suite that found it), ISSUE-017 (shared-state/delivery
  audit — consider a delivery-time re-check there, not here).
