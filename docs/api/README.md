# API Contracts — source of truth & sync process

Two OpenAPI 3.0.3 documents cover the two surfaces outside developers
actually integrate against:

| Document | Surface | Auth |
|---|---|---|
| [`public-v1.yaml`](./public-v1.yaml) | `POST /api/v1/messages` (integrators) | `Authorization: Bearer wasil_…`, scope `messages:send` |
| [`widget.yaml`](./widget.yaml) | `/api/widget/[publicId]/*` (embedded browser widget) | server-issued `sessionToken` capability (POST body) |

**Split rationale:** the two audiences never overlap (server integrators vs
website embedders), the auth models differ (bearer key vs capability token),
and a single file would exceed the ~400-line readability budget.

## zod is the runtime truth — this YAML is documentation

No validation logic is duplicated into code. The zod `parseBody` schemas in
the route handlers are authoritative; the YAML describes them. Nothing at
runtime reads these files.

### Mapping table

| Contract element | Source of truth |
|---|---|
| Field names, min/max lengths, required/optional | zod schemas in `src/app/api/v1/messages/route.ts`, `src/app/api/widget/[publicId]/{session,message,messages,rate,config}/route.ts` |
| Error body `{code,message,details?}` | `handleApiError` in `src/lib/server/http.ts` (`details` optional/free-form) |
| Error `code` values | `API_ERROR_CODES` in `src/lib/types.ts` + turn-level engine codes (`chat-engine.ts`: AGENT_PAUSED, AGENT_ARCHIVED, HUMAN_HANDLING, QUOTA_EXCEEDED, AI_PROVIDER, AI_EMPTY, NETWORK) surfaced by the v1 REST mapper |
| Rate-limit numbers | `rateLimit(...)` calls in each route (burst + Riyadh-day ceilings) |
| Widget config blob | `GET config/route.ts` clamping/normalization logic |
| SSE frames | `sseStream` + `runChatTurn` in `src/lib/server/chat-engine.ts` |

### Keeping the YAML in sync (manual checklist)

Run when touching any covered route, its zod schema, `API_ERROR_CODES`, or
`chat-engine.ts` SSE events — and include the check in the PR description:

1. Diff the route's zod schema against the YAML request schema (names,
   bounds, optionality, `additionalProperties`).
2. Diff thrown `HttpError` codes/statuses against the YAML responses.
3. For SSE changes: update the frame appendix below.
4. `node -e "require('js-yaml'); …" ` parse both files (command below) and
   re-read the changed section.

Parse check (both files must parse clean):

```bash
node -e "const y=require('js-yaml'),fs=require('fs');for(const f of ['docs/api/public-v1.yaml','docs/api/widget.yaml']){y.load(fs.readFileSync(f,'utf8'));console.log(f,'ok')}"
```

## SSE frame contract — `POST /api/widget/[publicId]/message`

Response: `200` with `content-type: text/event-stream; charset=utf-8`,
`cache-control: no-cache, no-transform`. OpenAPI 3.x cannot express streaming
bodies, so the frame sequence lives here (mirrors `chat-engine.ts` exactly):

```
data: {"type":"meta","conversationId":"…"}                    ← thread established/reused
data: {"type":"meta","conversationId":"…","sources":[…]}      ← RAG citations (Citation[]) when any
data: {"type":"delta","text":"…"}                             ← streamed reply chunks, arrival order
data: {"type":"done","messageId":"…","conversationId":"…","usage":{"inputTokens":N,"outputTokens":N}}
data: [DONE]
```

- **error frames** (any time before `done`, stream then ends with `[DONE]`):
  `data: {"type":"error","code":"…","message":"…"}\n\n` — engine codes:
  `NOT_FOUND, AGENT_PAUSED, AGENT_ARCHIVED, HUMAN_HANDLING, QUOTA_EXCEEDED,
  AI_PROVIDER, AI_EMPTY, NETWORK, INTERNAL`. `message` is **localized**
  (Arabic-first, English when the visitor writes English) so the widget can
  render it verbatim.
- **`[DONE]` sentinel** always terminates the stream, even after an error
  frame or an internal stream exception (`INTERNAL` error frame is emitted on
  exception before `[DONE]`).
- **Disconnect behavior:** a client abort mid-stream is safe — the engine's
  `finally` releases the turn lock and settles/releases the quota reservation;
  the server keeps draining silently (never retries content already emitted).

### One REST mapping note

The integrator endpoint (`POST /api/v1/messages`) runs the same engine
non-streaming: it collects the SSE sequence and maps engine error codes to
plain HTTP statuses (`AGENT_PAUSED/ARCHIVED/HUMAN_HANDLING` → 409,
`QUOTA_EXCEEDED` → 429, `AI_PROVIDER/AI_EMPTY/NETWORK` → 502, else 502) — see
`STATUS_BY_CODE` in `src/app/api/v1/messages/route.ts`.

## curl examples

Public API (one-shot answer):

```bash
curl -s -X POST https://app.wasil.ai/api/v1/messages \
  -H "Authorization: Bearer wasil_YOUR_KEY" \
  -H "Content-Type: application/json" \
  -d '{"publicId":"agg1metq2x9k","message":"ما هي ساعات العمل؟"}'
```

Widget surface (session → message):

```bash
S=$(curl -s -X POST https://app.wasil.ai/api/widget/agg1metq2x9k/session \
  -H "Content-Type: application/json" -H "Origin: https://customer.example" \
  -d '{"visitorId":"visitor-a1b2c3d4"}')
TOKEN=$(echo "$S" | node -e "let d='';process.stdin.on('data',c=>d+=c).on('end',()=>console.log(JSON.parse(d).sessionToken))")

curl -N -X POST https://app.wasil.ai/api/widget/agg1metq2x9k/message \
  -H "Content-Type: application/json" -H "Origin: https://customer.example" \
  -d "{\"visitorId\":\"visitor-a1b2c3d4\",\"sessionToken\":\"$TOKEN\",\"message\":\"مرحبا\"}"
```

## Related

- ISSUE-033 (this contract), ISSUE-026 (help content embeds the widget flow),
  ISSUE-036 (gate requires the published contract), ISSUE-004 (CI may add a
  YAML parse check).
