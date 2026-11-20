# Runbook — rollback (env / artifact / data)

**Scenario:** a deployed instance breaks after a release or configuration change —
typically boot-time 500s (the D19 class of failure) or a bad artifact. Covers three
rollback surfaces: environment, standalone artifact, database. Backup/restore drill and
scripts: **ISSUE-016**. Tagged releases & GHCR: **ISSUE-005**. Config bootstrap facts:
**D19** in [`../decisions/DECISIONS.md`](../decisions/DECISIONS.md).

## Symptoms

- Every request 500s immediately after a deploy or env change (gateway-level
  "Internal Server Error", not route-specific).
- Boot log shows the app exiting (instrumentation/config gate crash).
- Data appears missing/corrupted after a deploy that touched the DB volume.

## Diagnosis (read-only)

```bash
# 1. What layer changed? Check the three surfaces in order:
env | rg "DATABASE_URL|AUTH_SECRET|APP_URL|RESEND_API_KEY"   # env surface (values masked in shared logs)
ls -la "$(dirname "$DATABASE_URL")"/.auth-secret 2>/dev/null  # auto-generated secret present? (D19)
tail -30 server.log                                           # artifact/boot errors

# 2. Which artifact is running?
pgrep -af "standalone/server.js" || pgrep -af next-server

# 3. D19 pairing rule: APP_URL is only required when RESEND_API_KEY is set —
#    an APP_URL gate crash with no email config means the artifact predates D19.
```

## Action

### 1. Env rollback

- **[operator]** Restore the previous env values and restart.
- **AUTH_SECRET caution:** the secret keys AES-256-GCM field encryption (TOTP seeds,
  webhook secrets, WhatsApp tokens). Rolling back to an older `AUTH_SECRET` is fine only
  if the data was encrypted with it; **rotating it requires a re-encrypt migration**
  (decrypt with old key → write with new — see Security notes in `README.md`). Deleting
  `.auth-secret` intentionally triggers regeneration (D19) — only do this when field
  re-encryption is acceptable (it makes existing encrypted fields unreadable).

### 2. Artifact rollback

- **[operator]** Rebuild/redeploy the previous release:
  ```bash
  # tags/GHCR are ISSUE-005 scope; until then, rebuild from the previous commit:
  git checkout <previous-tag-or-sha>
  bun run build          # operator-run: NEVER beside the dev server (D18b)
  bun run start          # serves .next/standalone/server.js, logs to server.log
  ```
- Keep the same `DATABASE_URL` volume — the artifact is stateless, data is not.

### 3. Data rollback

- **[operator]** Do not improvise. Follow the backup/restore drill (ISSUE-016 owns the
  scripts and RPO/RTO targets); stop application writes first.

## Verify

```bash
curl -s http://localhost:3000/api/health | rg -o '"ok":\w+'            # ok:true
curl -s -o /dev/null -w '%{http_code}\n' -X POST http://localhost:3000/api/auth/login # auth surface answers
# Log in once in the browser; open one data view (Overview/Inbox) to prove sessions + data.
```

## Escalate when

- The same failure reappears after a clean rollback → the change is in data or an
  external dependency, not the artifact; capture `server.log` and file an issue.
- Field-encrypted features (2FA, webhook secrets) fail after secret restoration →
  run the re-encrypt migration path before more signups occur.
