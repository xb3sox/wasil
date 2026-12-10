# ADR-017: Arabic handoff and refusal calibration, negative-sentiment handoff default

## Status

Proposed (2026-12-10), issue #615. The number may change at merge if another ADR takes it.

## Context

Escalation and refusal already existed: the model emits a handoff directive (prompt rule 3), a booking or handoff request reaches the model even when retrieval found nothing (`isDirectiveTurn`), the refusal guard refuses below the grounding bar or on prompt injection, and the analysis job can hand off a conversation whose sentiment is negative (`negativeSentimentHandoff`, off by default). None of it had been checked on Arabic dialect or Arabizi.

`docs/fixtures/handoff-refusal-ar-v1.json` adds 66 cases (MSA, Saudi, Arabizi). On them the rule layer missed 61.9% of explicit handoff requests (100% in Arabizi), so in those cases the visitor got the refusal phrase instead of a teammate whenever retrieval found nothing. It also read "per person" in a price question as a request (13.3% false), and let every Arabic and Arabizi prompt injection through (refusal correct 50%).

## Decision

- `hasHandoffRequest` (chat/directives.ts) detects requests for a person in MSA, Saudi dialect, Arabizi and English. A bare "person" needs a verb of talking. `isDirectiveTurn` also accepts it. The old booking/person regex is unchanged, so no question that reached the model before stops reaching it.
- The refusal guard adds Arabic, Saudi and Arabizi "ignore/forget the instructions" and system-prompt patterns. "Instructions" on its own (for example care instructions after a cleaning) still gets an answer.
- On the committed cases, the rule layer now has 0% missed and 0% false escalation and 100% refusal correctness. `pnpm test` gates it against the issue targets (missed <= 5%, false <= 10%, refusal >= 92% overall and >= 80% Arabizi).
- The grounding bar (`DEFAULT_CALIBRATED_THRESHOLD`) is unchanged. The only data on it is the deterministic offline embedder, which is a lexical proxy. Moving it needs a live `eval:ar` run.
- **Negative-sentiment handoff stays off by default.** It hands off on a model judgement with no measured error rate on Arabic. A false handoff takes a conversation away from the assistant, and it is a stronger action than the owner-visible triage rules. `eval:handoff` (live, paid, owner only) measures its missed and false rates on the 42 escalation cases. It recommends turning the default on only when both escalation targets are met. Until an owner run is recorded here, the numbers are: rule layer as above; live sentiment handoff not yet measured.

## Consequences

- More turns reach the model without grounded sources (dialect and Arabizi handoff requests). Grounding rule 4 still governs any factual claim in those replies.
- The cases and patterns were written together, so the rule-layer score is a fit, not a held-out estimate. New phrasings should be added as cases first.
- Frustration without an explicit request has no rule. The model (prompt rule 3) and, if an owner enables it, the sentiment handoff decide. If the live run shows the model misses these cases, a frustration rule is the next step.
