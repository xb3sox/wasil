# Task 2-b (audit fixes) — Security/Hardening Patch — Work Record

**Task ID:** 2-b · **Scope:** Fix audit findings F-06, F-07, F-08, F-17, F-20 across 8 API route files.
**Note on filename collision:** `/agent-ctx/2-b-coder.md` already exists and belongs to a DIFFERENT task also numbered 2-b (Agents Module frontend). This record uses `2-b-audit-fix-coder.md` to avoid clobbering it.

## Fixes applied (all verified with `bunx tsc --noEmit` → exit 0, zero errors)

### 1. F-06 — `src/app/api/widget/[publicId]/session/route.ts`
- Lines 22–30: daily-cap constants copied from message route (`DAILY_WINDOW_MS`, `PER_IP_DAILY_LIMIT=100`, `PER_ORG_DAILY_FLOOR=100`).
- Lines 56–63: per-IP daily cap, key `wsession:daily:${ip}:${riyadhDayKey}` (message route's Riyadh-day key pattern), 429 Arabic: «تم تجاوز الحد اليومي لبدء المحادثات من هذا الجهاز — حاول مجددًا غدًا.»
- Lines 71–79: per-org daily cap via `getEntitlements(agent.orgId)` (reuse of the route's existing agent resolution), floor formula `Math.max(PER_ORG_DAILY_FLOOR, Math.ceil(ents.messagesPerMonth / 30))`, key `worg:daily:${orgId}:${dayKey}` — deliberately a SEPARATE bucket from the message route's `worg:` so session opens never consume the message budget. 429 Arabic: «تم تجاوز الحد اليومي لبدء المحادثات في هذه المساحة — حاول مجددًا غدًا.»
- Existing 10/min burst (`wsession:${ip}`) kept (line 53); thrown `HttpError` 429s get CORS via the existing catch (same as before).

### 2. F-07 — interactive `$transaction` wraps (writes only; audit/webhooks/notifications/`after()` summary/final read all stay OUTSIDE the tx callback)
- `src/app/api/conversations/[id]/takeover/route.ts` lines 21–36: `db.$transaction(async (tx) => { tx.conversation.update(HUMAN) → tx.message.create(join notice) → tx.conversation.update(lastMessageAt) })`.
- `src/app/api/conversations/[id]/resume-ai/route.ts` lines 19–30: same shape (AI flip → notice → lastMessageAt).
- `src/app/api/conversations/[id]/messages/route.ts` lines 69–86: `message.create` + `conversation.update` atomic; created message returned from tx so the 201 DTO is unchanged. `asNote` single-write path untouched.

### 3. F-08 — `src/app/api/knowledge/upload/route.ts` lines 50–58
- Pre-gate BEFORE `req.formData()`: `content-length` header read; if finite and `> MAX_FILE_BYTES + 1_048_576` → same 413 `HttpError` (`API_ERROR_CODES.VALIDATION`, «حجم الملف يتجاوز 10 ميجابايت», 413). Absent/garbage header falls through to the authoritative `file.size` check, which is unchanged.

### 4. F-20 — `src/app/api/health/route.ts` lines 19–30
- Removed `uptimeSec` and `version` from the public payload; `ok/service/checks/latencyMs` and 200/503 logic intact. No internal logging existed to preserve.

### 5. F-20 — `src/app/api/cron/retention/route.ts` lines 2, 23–30
- `token !== CRON_SECRET` → SHA-256 both sides (`createHash("sha256").update(x).digest()` → fixed 32-byte buffers) compared via `timingSafeEqual` (house pattern per `src/lib/server/auth.ts`/`totp.ts`). Dev/prod gating (`!CRON_SECRET` + `IS_PROD && !DEMO_MODE` → 404) untouched.

### 6. F-17 — `src/app/api/team/role/route.ts` lines 1–13 (matrix doc), 44–49 (guard)
- New check AFTER target fetch + self-lockout guard, BEFORE update: `if (!roleAtLeast(ctx.role, "OWNER") && membership.role === "ADMIN") throw HttpError 403 «تعديل أدوار المديرين متاح لمالك المساحة فقط»`. Acting role from `requireAuth` ctx (`ctx.role`, guard.ts exposes it); `roleAtLeast` encodes "below OWNER".
- Top comment block added documenting the matrix: OWNER → anyone except OWNER rows/self; ADMIN → AGENT_MANAGER/SUPPORT_AGENT/VIEWER rows only.
- NOT touched (per instructions): `team/[id]/route.ts`, invite route; `team/transfer-ownership/route.ts` path left free for the parent.

## Verification
- `bunx tsc --noEmit` from `/home/z/my-project`: **exit 0, no errors** (nothing introduced; no pre-existing errors surfaced either).
- No dev servers started, no lint run, no files outside the 8 listed touched.

## Notes for parent/other agents
1. Session-route org cap runs before the resume branch — a resume (no new conversation) also consumes one org daily slot; flagged as acceptable since the cap gates the endpoint, mirroring the message route's whole-POST gating.
2. F-17 guard checks the TARGET row's current role only (exactly as specified): an ADMIN can still promote a VIEWER→ADMIN per the given spec; if the audit wants ADMIN→assign-ADMIN blocked too, it's a 1-line addition in the same block.
3. `rateLimit` consumes a slot even when a later gate fails — same semantics the message route already had.
