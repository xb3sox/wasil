# 013 — Session & auth hardening review

| | |
|---|---|
| **Epic** | EP3 — Security hardening |
| **Labels** | `security` `hardening` |
| **Priority** | P1 |
| **Estimate** | M |
| **Depends on** | — |

## Problem
Auth primitives were added incrementally and never reviewed as a whole: sessions
are random tokens hashed SHA-256-at-rest (D19), a CSRF origin check rejects evil
origins, 2FA exists, field encryption keys off AUTH_SECRET. Un-reviewed gaps:
cookie flags, token lifecycle on privilege change, and the localStorage bearer
fallback that the CSP comment in `next.config.ts` calls an XSS amplifier.

## Context
- `src/lib/server/auth.ts` (sessions), `src/lib/server/totp.ts` (2FA),
  `src/lib/server/crypto.ts` (field encryption; D19 auto-generated secret),
  `src/app/api/auth/*`, role changes under `src/app/api/team/*`
- CSRF origin check exists (evil origin → 403); issue 009 drops `unsafe-inline`, shrinking XSS impact
- The bearer fallback needs a decision (remove or bound), not an assumption

## Acceptance criteria
- [ ] Cookie flags audited and fixed where needed (Secure, HttpOnly, SameSite) — table in PR
- [ ] Session token rotation on privilege/role change (role change, transfer-ownership, 2FA enrollment/disable) implemented or explicitly waived with rationale
- [ ] localStorage bearer fallback decided: removed, or bounded (scope + lifetime) with the XSS argument recorded
- [ ] 2FA enrollment flow complete: disabling requires a valid TOTP confirm; recovery path documented
- [ ] Threat-model summary added under docs/ (trust boundaries, session lifecycle, fallback decision)

## Out of scope
- CSP nonces (issue 009); SSO/OAuth providers; password policy or hashing changes; rate-limit policies (issue 010)

## Verification
- `bun run lint && bun run typecheck`
- `curl -si` on a login response → `Set-Cookie` carries the audited flags
- Cross-origin request with a forged Origin header → 403 (re-prove the CSRF check)
- Browser pass: localStorage holds no long-lived bearer token after the decision is implemented

## References
- `src/lib/server/auth.ts`, `totp.ts`, `crypto.ts`, `config.ts` (D19), `next.config.ts` comment, DECISIONS D19
