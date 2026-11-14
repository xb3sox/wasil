---
name: "Publish failure 2026-11-14 16:44 diagnosed: mid-edit source overlap — committed tree rebuilds clean (exit 0, verified artifact)"
id: "ISSUE-096"
labels: ["epic:platform", "agent-ready", "priority:critical"]
depends_on: ["ISSUE-094"]
assignees: []
milestone: "v1.0-readiness"
github: ""
---

# ISSUE-096 — Publish failure 16:44 diagnosed: mid-edit source overlap; committed tree rebuilds clean

## Overview

Follow-up to ISSUE-094 ("re-run Publish once"). Evidence shows the user DID re-publish:
the platform ran `.zscripts/build.sh` at **16:44:33–16:48:18** and the build **failed
in-sandbox without producing an artifact** (watchdog: "build ended without a fresh
artifact"). Root cause identified by reconstruction + decisive experiment; repo-side
publish chain now re-verified end-to-end on the committed tree.

## Evidence timeline (all sandbox-local, 2026-11-14)

| Time | Event | Source |
|---|---|---|
| 16:42–16:51 | ISSUE-095 session actively editing `inbox-chat-pane.tsx` / `inbox-details-pane.tsx` (committed 16:51:09 as 936e92c) | git log + /tmp browser-test artifacts |
| 16:44:33 | Watchdog detects build, coordinates | dev-watchdog.log |
| 16:44:33→16:48:18 | **exactly one** db-checkpoint line → build processes alive ≲30s, then gone | dev-watchdog.log |
| 16:48:18 | "build ended without a fresh artifact"; no leftover build_fullstack dir (platform cleans up on abort) | dev-watchdog.log, /tmp listing |
| — | **No OOM after 16:07** (sole kernel kill = dev server at 117s uptime, pid 1815) | dmesg |
| 17:16–17:17 | **Decisive experiment: coordinated rebuild of the committed tree → exit 0**, 56MB tarball | /tmp/build-diag.log |

## Root cause (consistent with every datum)

The 16:44 publish built the working tree **while ISSUE-095 edits were in flight**
(uncommitted, mid-edit). A source tree that doesn't compile fails `next build` in
seconds (set -e abort before packaging) — matching the single-checkpoint signature.
The failed build never produced a tarball, so the platform had nothing new to deploy;
`wasil.space-z.ai` keeps the ISSUE-094 platform-side 500 (no healthy backend —
unchanged, outside sandbox control).

Corroborating contrast: the 16:08 build (ISSUE-094) succeeded on the same code
because it ran BEFORE the ISSUE-095 edit window opened.

## Decisive experiment (17:16, coordinated per ISSUE-071 protocol)

`BUILD_ID=diag-1794676556 setsid -f bash .zscripts/build.sh` beside the production
server, watchdog v5 coordinating:

- bun install 1.58s (877 installs, no changes) → next build OK → standalone OK →
  db:push OK → tar **exit 0, 56MB, 3170 entries**.
- Artifact checks: `server.js` hostname pinned `0.0.0.0`; `db/custom.db` +
  `.auth-secret` packaged; **no WAL sidecars**; tar -tzf intact.
- Watchdog swapped :3000 to the fresh artifact; `/` and `/api/health` 200.
- Memory stayed healthy throughout (available ≈3.2GB, prod server 291MB).

## Root-cause verdict

1. **Build-stage failure at 16:44 = mid-edit source overlap** (process-level cause;
   the tree it built no longer exists — superseded by commit 936e92c).
2. **External 500 = platform-side deploy hop** (ISSUE-094 verdict, unchanged):
   instant stable 500 ×3 at 17:14, all paths.
3. The repo-side publish chain is healthy end-to-end as of 17:17.

## Operator handoff (platform console)

Re-run **Publish** now. The committed tree (≥936e92c) is proven buildable in-sandbox;
a fresh platform run retries the deploy hop that ISSUE-094 identified as the 500's
owner. If the platform still reports deploy success while the link 500s, it is the
ALB/domain binding (platform-side, per ISSUE-094 handoff).

## Process guard (new, prevents recurrence)

Publishing must not run while an agent session is mid-edit. Concrete rule for the
platform flow: the user should publish between agent turns (clean `git status`),
never during an active editing session. Repo-side guard is already in place: the
watchdog keeps :3000 alive and the old artifact serving when a build fails, so a
failed publish can never break the local preview.

## Follow-up applied (17:24, same work stream)

ISSUE-094's deferred trace slimming shipped with build verification (the
precondition it was blocked on): `outputFileTracingExcludes` for
`node_modules/typescript` in `next.config.ts` — coordinated rebuild → tarball
56→52MB (−20MB raw), 0 typescript entries in the tar, FC-identical
extracted-tarball boot → Ready 126ms + all routes 200, :3000 serving the slim
artifact, tsc 0 / eslint 0e / vitest 300.

## Self-verification

- All commands executed in-session; watchdog log, dmesg, /tmp listings quoted.
- The platform deploy hop remains unverifiable from the sandbox — disclosed, not
  claimed fixed. The verified deliverable: committed tree → exit-0 build →
  integrity-checked artifact → :3000 serving it.
