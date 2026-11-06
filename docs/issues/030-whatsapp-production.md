# 030 — WhatsApp production approval + template management

| | |
|---|---|
| **Epic** | EP7 — Production blockers |
| **Labels** | `blocked` `quality` |
| **Priority** | P1 |
| **Estimate** | M |
| **Depends on** | 012 |

## Problem
The WhatsApp channel ships with webhook verification scaffolding
(`WHATSAPP_APP_SECRET`) and a simulate path, but live traffic requires Meta
app review, production phone number, and approved message templates. No
credentials exist in this environment.

## Context
- `src/lib/server/integrations.ts`, channels UI (Slice F), webhook route with
  signature checks (audit in issue 012)
- Meta review requires: privacy policy URL, business verification, demo video
- Inbound messages + handoff already modeled in inbox

## Acceptance criteria
- [ ] Meta app-review submission package (privacy URL, permissions list,
      demo video script) prepared
- [ ] Template messages used by the agent are listed and submitted for approval
- [ ] Live webhook verified end-to-end with a test number once approved
- [ ] Simulate path gated to non-production (never reachable with live creds)
- [ ] Channel UI status reflects real Meta approval state

## Out of scope
- Other channels (web widget, API), pricing/metering changes

## Verification
- With test credentials: inbound message → inbox → agent reply → delivery
  receipt; signature failure → 403

## References
- TASKS.md Slice F + Blocked list, `.env.example` (WHATSAPP_*)
