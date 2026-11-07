# Security Policy — Wasil AI (واصل AI)

## Supported versions

| Version | Supported |
|---|---|
| `main` (development) | ✅ |
| tagged releases | ✅ latest tag only |

## Reporting a vulnerability

**Do not open a public issue or PR for a security problem.**

1. **Preferred:** GitHub *Private vulnerability reporting* (Security tab →
   "Report a vulnerability") — enables private discussion and a fix credit.
2. **Alternative:** email the security contact listed in the repository owner's
   profile. (Placeholder — set the real address before going public.)

Please include: affected component / `file:line` if known, reproduction steps,
impact assessment, and any proof-of-concept. Do not test against third-party
production instances.

## Response targets

| Stage | Target |
|---|---|
| Acknowledgement | 72 hours |
| Triage & severity rating | 7 days |
| Fix or mitigation | critical 14d · high 30d · medium/low next cycle |

## Scope

**In:** this repository's application code, API surface (`/api/**`), widget embed
(`public/widget.js`), auth/session handling, webhook endpoints, billing sandbox logic.

**Out of scope** (report via normal channels instead): sandbox/infrastructure
tooling (`.zscripts/`, `scripts/dev-watchdog.sh`), social engineering, volumetric
DoS, automated scanner output without a demonstrated path, demos seeded with fake data.

## Known-issue tracking

Roadmap security work items are pinned in `issues/` (e.g. ISSUE-012 webhook replay,
ISSUE-039 SSRF bypass) — check the tracker before reporting a duplicate.
