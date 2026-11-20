# Marketing Honesty Law (binding)

> Extracted from the ISSUE-104 research (`docs/archive/UX-RESEARCH.md` §2) so the
> rule survives the archived spec. Every marketing surface (landing, pricing,
> comparison, showcase, JSON-LD) must respect this table. Code comments cite this
> file as `docs/MARKETING_HONESTY.md`.

| Claim area | Reality | Required language |
|---|---|---|
| WhatsApp | Cloud API contract implemented fail-closed; live traffic needs Meta review — ISSUE-030 open; demo channel is `WHATSAPP_SIM` | "WhatsApp-ready (sandbox until Meta approval)" — never "live WhatsApp" |
| Payments | Stripe sandbox-label; live needs a Saudi PSP — ISSUE-027 open; paid plans 503 without provider in prod | "Stripe-ready billing", "sandbox checkout" — no Mada/Apple Pay claims |
| ZATCA e-invoicing | Not implemented — ISSUE-028 open | No compliance claims; "VAT at checkout, review pending" |
| PDPL | Export/delete/retention machinery exists; certification pending — ISSUE-029 open; legal pages carry a draft badge | "Data controls built in", not "PDPL certified" |
| Testimonials | Illustrative personas with on-page disclosure | Disclosure note stays adjacent; no fabricated named customers/photos |
| Stats | Capability facts only ("٥ دقائق", 24/7, عربي/إنجليزي, ١ نقرة) | No traction/user counts, no count-up numerals |

Standing rules:
- Sample-data fragments inside product mockups keep visible captions (min `text-xs`).
- No "trusted by N businesses" lines, no fabricated metrics or logos.
- JSON-LD stays in sync with visible plans/FAQ (test-pinned).
- When ISSUE-027/028/029/030 close, update this table in the same change.
