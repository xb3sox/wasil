# WhatsApp message templates — agent-used set + approval status (ISSUE-030)

> Ported from the legacy app (`archive/legacy-v1`, issue #78). File paths, Prisma models and issue numbers below refer to that codebase; map them to the current packages before acting on them.

Policy frame: inside the 24-hour customer-service window the agent replies
free-form (inbound-triggered turns — the shipped pipeline). **Outside** that
window, Meta only delivers pre-approved **template messages** — this
document enumerates the templates the product will use, tracks their
approval status, and is the submission checklist when WABA access exists.

Approval status legend: `NOT SUBMITTED` (blocked — no WABA/Meta access in
this environment) · `PENDING` (filed, awaiting Meta) · `APPROVED` ·
`REJECTED` (reason + rework noted).

## Template register

| #   | Name (template id)         | Category | Trigger                                                                   | Body (AR / EN)                                                                                                                                                                          | Variables                   | Status        |
| --- | -------------------------- | -------- | ------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------- | ------------- |
| 1   | `escalation_handoff`       | UTILITY  | Agent escalates to a human; customer must be told a person is taking over | "تم تحويل محادثتك إلى أحد موظفينا وسيتواصل معك قريبًا. رقم المتابعة: {{1}}" / "Your conversation has been handed to our team — they will follow up shortly. Reference: {{1}}"           | `{{1}}` conversation ref    | NOT SUBMITTED |
| 2   | `appointment_confirmation` | UTILITY  | Appointment booked through the agent                                      | "تم تأكيد موعدك بتاريخ {{1}} الساعة {{2}}. للتعديل أو الإلغاء رد على هذه الرسالة." / "Your appointment is confirmed for {{1}} at {{2}}. Reply to this message to reschedule or cancel." | `{{1}}` date · `{{2}}` time | NOT SUBMITTED |
| 3   | `lead_followup`            | UTILITY  | Lead captured but conversation went cold before qualification completed   | "شكرًا لاهتمامك، {{1}}. هل تود المتابعة في استفسارك؟ نسعد بخدمتك." / "Thank you for your interest, {{1}}. Would you like to continue your inquiry? We're happy to help."                | `{{1}}` lead name           | NOT SUBMITTED |
| 4   | `resolution_csat`          | UTILITY  | Conversation resolved by the agent; CSAT survey outside the window        | "كيف كانت تجربتك معنا اليوم؟ قيّم من 1 إلى 5 بالرد على هذه الرسالة." / "How was your experience today? Reply with a rating from 1 to 5."                                                | none                        | NOT SUBMITTED |
| 5   | `agent_offline_notice`     | UTILITY  | Customer writes outside the business's configured working hours           | "شكرًا لتواصلك معنا. ساعات عملنا {{1}}. سنرد فور عودتنا." / "Thanks for reaching out. Our working hours are {{1}}. We'll reply as soon as we're back."                                  | `{{1}}` hours line          | NOT SUBMITTED |

## Submission rules we will follow (Meta template policy)

- Every template maps to a **real product flow** above — no marketing
  templates to cold numbers, ever; `MARKETING` category is deliberately
  unused in this set.
- Variables are positional (`{{1}}`…), no emojis in body (policy-safe),
  AR is the primary locale with an EN twin per template (both filed).
- Rejections get the reason recorded here + a rework note — never silently
  dropped from the register.
- `away_window_reply` (a generic free-text reply outside the window) is
  **not** a template: outside-window free-form is not deliverable by
  design; the flows above cover the real cases.

## Why these five (traceability)

Derived from the shipped conversation engine's action set
(`src/lib/server/chat-engine.ts`): `escalated` → #1, `appointment_created`
→ #2, `lead_created` → #3, resolution/CSAT flow → #4, business-hours gate →
#5. If the engine grows a customer-facing action, this register grows with
it — the register and the engine's action set are kept in lockstep.

## Status

BLOCKED (external): template submission requires WABA access + the
production phone number (see `whatsapp-app-review.md` §1). All five bodies
are final-draft, policy-reviewed against Meta's published template rules,
and ready to paste into the WhatsApp Manager the day access exists.
