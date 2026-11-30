# Go-live runbook (public launch gate)

**Issue:** #142 · **Epic:** #25 Launch · **Last reviewed:** 2026-12-01

Public launch happens only when every row in the gate table is **pass** with an evidence link. Nothing has been deployed yet and there is no staging environment: hosting, region and domain are an owner decision (#135), and the staging stack and deploy pipeline are #134. The drills below are written down but **have not been executed**.

This runbook supersedes the restore steps in `docs/BACKUP_AND_RESTORE.md` and the stack in `docs/DEPLOYMENT.md` for launch purposes: those two documents still describe Qdrant and Chatwoot, which the current code does not need (vectors live in Postgres with pgvector).

## Status legend

| Status                 | Meaning                                                                               |
| ---------------------- | ------------------------------------------------------------------------------------- |
| **blocked-on-owner**   | Needs an owner decision, account, key, legal text or a real phone number first.       |
| **blocked-on-staging** | The repo side exists; it can only be proven on a deployed staging or production host. |
| **ready**              | Can be run and evidenced today, without staging or owner input.                       |
| **pass**               | Done, with the evidence link filled in. Only the item owner sets this.                |

"Owner" in the table is the role responsible for the evidence: **Owner** = the product owner (human); **Eng** = whoever operates the deployment.

## Gate table

| #   | Item                                    | Owner | Pass criterion                                                                                                                                                                                             | Status             | Evidence |
| --- | --------------------------------------- | ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------ | -------- |
| G1  | Hosting, region, domain chosen          | Owner | #135 closed: host + region in `DECISIONS.md` (created by #135), DNS access, secrets in the host's secret manager                                                                                           | blocked-on-owner   |          |
| G2  | Staging + deploy pipeline               | Eng   | #134 closed: web and worker images build in CI, staging reachable over https                                                                                                                               | blocked-on-owner   |          |
| G3  | Production-config guard passes          | Eng   | Web build, web start and worker start all succeed with `NODE_ENV=production` and the real secrets (guard: `packages/api/src/production-config.ts`); log shows no `Invalid production configuration` line   | blocked-on-staging |          |
| G4  | Migrations applied                      | Eng   | `db:status` on the target database lists `Pending migrations: (none)` ([recipe](#migrations))                                                                                                              | blocked-on-staging |          |
| G5  | Postgres backup + timed restore drill   | Eng   | Restore of last night's backup into an empty pgvector database finishes inside the RTO, the checks in [Restore drill](#postgres-backup-and-restore-drill) pass, and the elapsed time is recorded           | blocked-on-staging |          |
| G6  | S3 bucket backup + restore drill        | Eng   | Bucket versioning (or a scheduled copy) is on; one deleted test object is restored and its knowledge source opens again ([recipe](#s3-bucket-backup-and-restore))                                          | blocked-on-staging |          |
| G7  | `SECRETS_ENCRYPTION_KEY` escrowed       | Owner | The key is stored outside the host (second secret store or offline), and the restore drill (G5) used that copy. Without it, restored WhatsApp tokens, tool secrets and the audit hash chain are unreadable | blocked-on-owner   |          |
| G8  | Error tracking on (PostHog)             | Eng   | `NEXT_PUBLIC_POSTHOG_KEY` is set at build and runtime, and a deliberate test error from staging shows up in PostHog error tracking ([recipe](#error-tracking))                                             | blocked-on-owner   |          |
| G9  | Uptime alert on `/api/health`           | Eng   | External monitor polls `GET /api/health` every 1 min, alerts a human after 2 failures; a test alert was received ([recipe](#uptime-alerts))                                                                | blocked-on-staging |          |
| G10 | Worker running and alerting             | Eng   | Worker container healthy (Docker `HEALTHCHECK`), logs show the WhatsApp outbox sweep and, with Moyasar, `Billing reconciliation pass`; an alert fires when the container is unhealthy ([recipe](#worker))  | blocked-on-staging |          |
| G11 | Load test at target                     | Eng   | Proposed target met: 50 RPS mixed traffic for 10 min, 5xx < 0.1 %, p95 < 500 ms on non-chat routes, chat time to first token p95 < 800 ms ([recipe](#load-test))                                           | blocked-on-staging |          |
| G12 | Security pass                           | Eng   | Open P0/P1 security findings = 0 ([process](#security-findings-process)); `pnpm audit:deps` green on the release commit                                                                                    | blocked-on-staging |          |
| G13 | Accessibility pass                      | Eng   | No open `accessibility` issue rated P0/P1; key pages checked in ar and en ([recipe](#accessibility-pass))                                                                                                  | ready              |          |
| G14 | Billing provider selected and keys live | Owner | Moyasar live keys supplied (#72); billing-web provider switched to Moyasar (see [Moyasar webhook](#moyasar-webhook)); pricing approved (#70)                                                               | blocked-on-owner   |          |
| G15 | Moyasar webhook verified                | Eng   | Moyasar dashboard shows the webhook verified against `https://<domain>/api/billing/webhook/moyasar`; one test payment settles and appears in billing status ([recipe](#moyasar-webhook))                   | blocked-on-owner   |          |
| G16 | ZATCA seller profile configured         | Owner | Seller details supplied (#73, #130); all required `ZATCA_SELLER_*` set on web and worker; `/admin` shows invoicing on; one invoice reviewed by an accountant (`docs/OPERATIONS.md` section 3)              | blocked-on-owner   |          |
| G17 | Legal pages counsel-approved            | Owner | #118 closed: signed AR + EN privacy, terms, refund, cookie, DPA texts published                                                                                                                            | blocked-on-owner   |          |
| G18 | Production LLM and embeddings           | Owner | #136 closed: `AI_CHAT_PROVIDER` / `AI_EMBEDDING_PROVIDER` chosen and keys supplied (or `offline` chosen on purpose)                                                                                        | blocked-on-owner   |          |
| G19 | WhatsApp production acceptance          | Owner | #140 closed: real-number loop recorded (inbound, AI reply, takeover, staff reply, resume, receipts, template send); Meta business verification (#68) done                                                  | blocked-on-owner   |          |
| G20 | Launch journey green                    | Eng   | The launch journey E2E (#133, `apps/web/e2e`) is green on the release commit in CI, and one manual run of the same journey passes on staging                                                               | blocked-on-staging |          |
| G21 | Rollback plan rehearsed                 | Eng   | One rollback to the previous image done on staging and timed ([plan](#rollback-plan))                                                                                                                      | blocked-on-owner   |          |

G2, G14, G15 and G21 are marked blocked-on-owner because they wait on #135 (and #72 for Moyasar), not on code in this repo.

## Recipes

Every command below uses scripts and variables that exist in this repo. Commands that need a host are **not executed** yet; record the real output as the evidence link.

### Migrations

Apply, then confirm nothing is pending (same commands as the `CI / Publish db` workflow, `.github/workflows/publish-db.yml`):

```bash
pnpm with-env pnpm --filter @workspace/db db:check
pnpm with-env pnpm --filter @workspace/db db:migrate
pnpm with-env pnpm --filter @workspace/db db:status   # expect "Pending migrations: (none)"
```

Migrations are additive and forward-only (drizzle has no down migrations). Apply them **before** starting the new web and worker images.

### Postgres backup and restore drill

Targets from `docs/BACKUP_AND_RESTORE.md`: RPO < 1 h, RTO < 30 min. A nightly logical dump alone gives an RPO of up to 24 h: meeting 1 h needs the host's point-in-time recovery (WAL archiving) or managed backups, which is part of #135.

Backup (custom format, from any machine with the Postgres 18 client tools):

```bash
pg_dump --format=custom --no-owner --no-privileges \
  --file="wasil_$(date +%Y%m%d_%H%M%S).dump" "$DATABASE_URL"
```

Timed restore into a **new, empty** database running the same image as production (`pgvector/pgvector:pg18`, see `docker-compose.yml`), never into the live one:

```bash
RESTORE_URL="postgresql://<user>:<password>@<restore-host>:5432/wasil_restore"
time pg_restore --no-owner --no-privileges --exit-on-error \
  --dbname="$RESTORE_URL" wasil_<timestamp>.dump
```

Rules:

- Restore the whole dump (schema + data) into an empty database. Do **not** use `--data-only` into an existing schema: the append-only triggers on `tax_invoice`, `tax_invoice_line` (migration `0038_tax_invoice.sql`) and `audit_event` (`0040_audit_append_only.sql`) would reject the rows. A full restore creates those triggers after the data, so it works.
- The target server must have the `vector` extension available (the pgvector image has it); the dump recreates it (`0016_tearful_power_man.sql`).

Checks after the restore (all must pass, paste the output as evidence):

```bash
DATABASE_URL="$RESTORE_URL" pnpm --filter @workspace/db db:status   # Pending migrations: (none)
psql "$RESTORE_URL" -c "SELECT extname, extversion FROM pg_extension WHERE extname = 'vector';"
psql "$RESTORE_URL" -c "SELECT tgname FROM pg_trigger WHERE tgname IN ('tax_invoice_append_only','tax_invoice_line_append_only','tax_invoice_line_with_invoice','audit_event_append_only');"
psql "$RESTORE_URL" -c "SELECT count(*) FROM organization; SELECT count(*) FROM tax_invoice; SELECT count(*) FROM audit_event;"
```

Compare the counts with the same queries on the source taken at dump time. Then point a staging web instance at the restored database (with the escrowed `SECRETS_ENCRYPTION_KEY`, G7), sign in, open a conversation and a knowledge source. Record: dump size, restore wall-clock time, total time to a working app.

### S3 bucket backup and restore

The app stores uploads (knowledge files, attachments) in the bucket named by `S3_BUCKET`, reached through `S3_ENDPOINT` with `S3_ACCESS_KEY_ID` / `S3_SECRET_ACCESS_KEY` (`S3_REGION` optional). The repo has no S3 tooling of its own; use the provider's features:

1. Turn on bucket **versioning** (S3, R2 and most S3-compatible stores support it), or schedule a copy of the bucket to a second bucket or region with the provider's replication or any S3 sync tool.
2. Drill: upload a test knowledge file on staging, delete its object in the bucket, restore the previous version (or copy it back from the backup bucket), and confirm the knowledge source still opens and re-indexes.
3. Record the restore time and the tool used.

Database and bucket backups must be taken close together: rows point at object keys, so a database restored to a time before an upload references objects that may be gone, and the reverse.

### Error tracking

What is wired today (checked in code):

- **PostHog** is the only active monitoring provider (`packages/monitoring/web/src/providers/index.ts` and `server.ts` export PostHog). It captures unhandled browser errors and rejections, server request errors (`apps/web/instrumentation.ts` → `onRequestError`) and API 5xx errors (`packages/api/src/utils/on-error.ts`).
- It is **off when `NEXT_PUBLIC_POSTHOG_KEY` is unset or empty** (made optional in #249). The production guard does not check it, so a deployment without the key starts normally and reports nothing. That is why G8 is a manual gate.
- `NEXT_PUBLIC_POSTHOG_HOST` defaults to `https://us.i.posthog.com`; set it to the region the owner chooses (EU or self-hosted may matter for data residency, #135). It is a `NEXT_PUBLIC_` value, so it is baked in at **build** time as well as read at runtime: set both before `next build`.
- **Sentry** code exists in `packages/monitoring/web/src/providers/sentry/` but is not selected, and its variables are not in `turbo.json`. Using Sentry instead of PostHog is a code change (switch the provider exports and add `NEXT_PUBLIC_SENTRY_DSN` to `turbo.json`), not a setting.
- The **worker** does not send errors to PostHog: it logs them (structured JSON on stdout). Worker failures are covered by G10 (container health + log alerts), not by G8.

Pass evidence for G8: a screenshot or link of one test error from staging in PostHog error tracking (for example, from the browser console on a staging page: `setTimeout(() => { throw new Error("go-live G8 test") })`), plus a PostHog alert rule on new error spikes routed to a human.

### Uptime alerts

- Monitor `GET https://<domain>/api/health` (expects HTTP 200 and `{"status":"ok"}`) from an external uptime service, every 1 min, alert after 2 consecutive failures, to at least one phone and one email.
- Do **not** monitor `/api/status`: since #254 it needs a signed-in global admin outside local development, so an unauthenticated probe would always fail.
- Limit: `/api/health` is liveness only. It answers before the rate limiter and does not touch the database (`packages/api/src/monitor.ts`), so it stays green during a database outage. Add a second check that exercises the database, for example a synthetic `GET /api/widget/<agentId>/config` for a published test agent every 5 min (that route reads the agent row). A database-aware readiness endpoint is a follow-up.
- Also alert on the host's own signals: container restarts, disk above 80 %, database connections near the limit.

### Worker

The worker (`apps/worker`, image `apps/worker/Dockerfile`) runs ingestion, the WhatsApp outbox, appointment notice emails and Moyasar reconciliation in one process. It has no HTTP port:

- **Health:** it touches `wasil-worker.alive` in the OS temp directory every 15 s; the Dockerfile `HEALTHCHECK` fails when the file is older than 60 s. Alert when the container is unhealthy or restarts.
- **Shutdown:** give it a stop grace period of 45 s (it drains for up to 30 s after SIGTERM).
- **Logs to look for** (from `apps/worker/src/index.ts`): `Starting Wasil background ingestion worker` at start; `WhatsApp outbox swept` when the sweep did work; `Billing reconciliation pass` when reconciliation claimed rows. Alert on `Billing reconciliation failed`, `Billing reconciliation unavailable`, `WhatsApp outbox sweep failed` and `Wasil worker loop crashed`.
- **Billing reconciliation runs only when `MOYASAR_SECRET_KEY` is set on the worker.** Without it the loop is skipped silently. Set the same billing, ZATCA and database variables on the worker as on the web app.

### Load test

**Proposed target (an assumption to confirm, not a measured need).** No launch-scale figure exists in the repo. Assumed first-launch scale: 50 active workspaces, 2 concurrent visitor conversations each at peak (100 conversations), one visitor turn per 30 s (~3.5 chat turns/s), and about 10 lightweight requests (widget config, message history, dashboard reads) per turn. That gives ~35 RPS; with ~1.5x headroom the proposal is **50 RPS sustained for 10 min, of which 5 RPS are chat turns**. Latency targets come from `docs/QUALITY_GATES.md` (time to first token p95 < 800 ms, total turn p95 < 3.5 s); non-chat p95 < 500 ms and 5xx < 0.1 % are proposed here.

Before running:

- **Rate limits will dominate a naive test.** The API allows 300 requests/min per client IP globally (`GLOBAL_IP_LIMIT_PER_MINUTE`), and the widget chat adds 120/min per IP and 20/min per session by default (`packages/api/src/modules/abuse/service.ts`). `IP_RATE_LIMIT_MULTIPLIER` is ignored off localhost and rejected by the production guard. So either generate load from many source IPs (a distributed load-test service, or several runners), or raise the per-IP, per-session and per-workspace limits for one staging test workspace only, through its row in the `workspace_abuse_config` table (there is no UI for it), and keep the global per-IP limit in mind. The per-workspace limit also defaults from the plan, so a free test workspace may throttle first. Count 429 responses separately; they are not errors.
- **Model mode:** run once with `AI_CHAT_PROVIDER=offline` and `AI_EMBEDDING_PROVIDER=offline` to measure the platform itself without model cost, and a short run with the real provider to measure time to first token. Never load-test against a production workspace or a live model key without a spend cap.
- **Widget origin:** widget requests must send an `Origin` header that is in the test agent's allowed domains.

Traffic mix (per second at target): 5 x `POST /api/widget/<agentId>/chat/stream` (body: `{"messages":[{"role":"user","content":"..."}],"visitorId":"<unique per virtual user>"}`), 30 x `GET /api/widget/<agentId>/config`, 10 x `GET /api/widget/<agentId>/conversations/<conversationId>/messages` (conversation id and token from the `X-Conversation-Id` and `X-Visitor-Token` response headers of the first chat turn), 5 x `GET /api/health`.

No load-test tool is a repo dependency, and none is to be added. Use any HTTP load tool on the runner (for example k6, autocannon or oha, installed on the runner, not in the repo); attach the tool's summary (RPS, p50/p95/p99 per route, status code counts) as the G11 evidence, together with database CPU and connection counts during the run.

### Security findings process

"P0/P1 = 0" is counted like this until a severity label exists:

1. **Findings sources:** the Codex review on every PR (round files and the final verdict posted as a PR comment), `docs/audit/06-codex-review.md` (the pre-launch audit), a Strix (or equivalent) black-box scan of **staging** before launch, and `pnpm audit:deps` (fails on high/critical advisories not allowlisted in `tooling/scripts/audit-allowlist.json`; the weekly `CI / Advisories` workflow reports new ones).
2. **Triage:** each finding becomes a GitHub issue with `type:bug`. P0 (exploitable now: auth bypass, cross-tenant data, payment tampering, secret exposure) and P1 (exploitable with preconditions, or a broken security control) also get `release-blocker`, and the title starts with `[P0]` or `[P1]`. Proposal: add dedicated `security` and `severity:P0` / `severity:P1` labels.
3. **Gate query** (must return nothing on launch day):

```bash
gh issue list -R xb3sox/wasil --state open --label release-blocker --label type:bug --search "P0 OR P1 in:title"
```

4. Each closed finding links the fixing PR and, for scan findings, a re-scan showing it is gone.

### Accessibility pass

- Run the existing E2E suite (`pnpm --filter web test:e2e`), which already includes the Arabic RTL smoke test and the launch journey.
- Check by hand, in ar and en, at 375 px and desktop: landing, sign-in, sign-up, dashboard home, inbox, agent setup, knowledge, billing, the widget and the hosted chat page. Keyboard only, screen reader (NVDA or VoiceOver) on sign-in, widget chat and inbox reply, and an automated audit (Lighthouse accessibility in Chrome DevTools, no repo dependency).
- File each problem as an issue with the `accessibility` label; P0/P1 (blocks a task for keyboard or screen-reader users, or contrast below WCAG AA on primary actions) block launch.

### Moyasar webhook

1. **Select Moyasar in code.** The billing-web package currently exports the Stripe provider (`packages/billing/web/src/providers/index.ts` and `env.ts`), so the API's webhook route is `/api/billing/webhook/stripe` until that switch is made. The route is `/api/billing/webhook/<provider>` (`packages/api/src/modules/billing/router.ts`). Switching both exports to Moyasar is a small code PR, tracked under G14.
2. Set `MOYASAR_SECRET_KEY`, `MOYASAR_WEBHOOK_SECRET` (16+ chars) and optionally `MOYASAR_PUBLISHABLE_KEY` on web and worker (rules: `docs/OPERATIONS.md` section 4).
3. Set `MOYASAR_LOG_WEBHOOK_VERIFICATION_CODE=true` on the web app **only for the setup window**, register `https://<domain>/api/billing/webhook/moyasar` in the Moyasar dashboard with the same secret token, read the code from the log line `[moyasar] webhook verification code: ...`, finish verification, then remove the variable and redeploy.
4. Make one payment with Moyasar test keys on staging; confirm it settles via the webhook, and that reconciliation (G10) picks up one where the webhook was blocked on purpose. Refunds are done from the Moyasar dashboard (#141).

### Rollback plan

Blocked until the host (#135) and the deploy pipeline (#134) exist; there is no web Dockerfile yet, and `CI / Publish / Web` still targets Vercel while ADR-011 chooses a Docker host. The plan to rehearse once they exist:

1. **Keep the previous release deployable:** tag every image with the commit SHA; keep at least the last 3.
2. **Code rollback:** redeploy the previous web and worker images together. Because migrations are additive, the previous code runs on the newer schema, so the database is **not** rolled back.
3. **Bad migration or data corruption:** stop the worker, then restore into a new database (G5 recipe) and switch `DATABASE_URL`; accept the data loss window (RPO) and say so in the incident note. Never run a destructive migration as a rollback.
4. **Feature-level off switches:** unset `MOYASAR_SECRET_KEY` on the worker to stop reconciliation; leave the ZATCA seller profile incomplete to stop invoice generation (`docs/OPERATIONS.md` section 3).
5. Record the rollback time in the G21 evidence.

## Known gaps (follow-ups, not blocking this runbook)

- No database-aware readiness endpoint; `/api/health` is liveness only.
- Worker errors are logged only; they do not reach PostHog.
- Sentry is not wired; PostHog is the only error tracker.
- Moyasar is implemented but not the selected billing provider.
- No web Dockerfile and no `docs/runbooks/deploy.md` yet (#134).
- `docs/OPERATIONS.md` section 4 still says Stripe keys are always required; since #249 they are required only when `MOYASAR_SECRET_KEY` is unset.
- `docs/BACKUP_AND_RESTORE.md` and `docs/DEPLOYMENT.md` still describe Qdrant and Chatwoot.
