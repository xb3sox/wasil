# Definition of Done (DoD) + verification protocol

The checkable bar every change must clear before "done" is claimed — by agents, in the
ISSUE-002 PR template, and at the production gate (ISSUE-036). This is protocol, not
tooling: machine enforcement lives in CI (ISSUE-004/024), not here.

## DoD checklist

- [ ] `bun run lint` — 0 errors · `bun run typecheck` — exit 0.
- [ ] Shortcut: `bun run verify` runs lint + typecheck + test in one command and is
      what the pre-commit hook (`.githooks/`, install: `git config core.hooksPath
      .githooks`) enforces — see `docs/CONSTITUTION.md` A2/A7.
- [ ] `bun test` green — invoke as **`bun run test`** (raw `bun test` is not the repo's
      runner). Mandatory since ISSUE-031. Extend regression pins when touching auth,
      tenancy, quota, SSRF, or webhook behavior.
- [ ] Targeted browser check of every touched surface — name the routes, verify AR + EN,
      RTL intact, no console errors.
- [ ] Accessibility: touched interactive surfaces stay axe-clean (0 critical/serious —
      method + waivers in `docs/A11Y_AUDIT.md`) and keyboard-reachable (global
      `:focus-visible` never suppressed; icon-only buttons keep `aria-label`).
- [ ] `scripts/load-validate.sh` run when the change touches server memory or hot paths —
      pass = anon steady ≤1.6GB, no unexplained deaths, all core routes 2xx. Thresholds
      are the scripts' own: watchdog kills proactively at ~1.72GB (RSS_LIMIT_KB
      1803366), kernel kill observed at anon 1.848GB (D18).
- [ ] `docs/decisions/DECISIONS.md` ADR entry (next D-number) for any architectural choice.
- [ ] Issue acceptance checkboxes updated in the PR; PR linked as evidence
      (agent contract steps 5–7).
- [ ] Minimal diff honoring the issue's *Do Not Modify* scope — no drive-by reformats,
      no scope creep.

## Evidence protocol

Paste the **exact commands run and their raw output** — never prose summaries like
"tests pass":

| Check | What to paste |
|---|---|
| lint / typecheck | command + exit code (`echo $?`) |
| tests | the summary line (`Test Files … Tests … passed …`) |
| load-validate | **Phase C log tail only** (`anon=…` samples + final verdict) — not the full 8-minute log |
| health | the curl status code (e.g. `200`) |

## load-validate skip rule

`scripts/load-validate.sh` may be skipped **only** for pure-copy, docs, or UI-copy
changes. The PR must state: `load-validate skipped because <reason>`.

## Sandbox laws (non-negotiable)

- **Never `next build` while the dev server runs** (D18b — global kernel OOM). Build
  proof comes from CI (ISSUE-004).
- Always `bun run test`, never raw `bun test`.
- Restart a dead dev server with `bun run dev`; memory watchdog:
  `setsid -f bash -c 'exec scripts/dev-watchdog.sh'`.

Related: `issues/README.md` (agent contract) · ISSUE-006 (AGENTS.md pointer) ·
ISSUE-002 (PR checklist mirror) · ISSUE-031 (regression suite) · ISSUE-036 (gate re-uses
this DoD).
