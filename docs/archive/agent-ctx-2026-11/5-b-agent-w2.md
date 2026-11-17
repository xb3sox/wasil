# Task 5-b — Agents-domain power-UX wave (Breadcrumb / Resizable / HoverCard)

Agent: W2 · Task ID: 5-b · Date: 2025-02 (wave E follow-up, ISSUE-092 kit adoption)

## Verdicts

| Component | Verdict | Reason |
|---|---|---|
| Breadcrumb | **ADOPTED** | agent-detail header gained Agents / {name} trail; parent navigates via store `navigate("agents")` |
| Resizable | **SKIPPED (evidence)** | No two-pane layout exists in owned files |
| HoverCard | **SKIPPED (evidence)** | No title-attribute-only chips / truncated chunk content in the preview sheet |

## Evidence (why the skips are honest, not lazy)

### Resizable — SKIP
- `playground.tsx` (313 lines, fully read): renders a single chat column — optional header row (L169–178), `MessageScroller` with dvh clamps (L181–247), suggestions + input (L250–310). There is NO agent info/config rail content in the file to pair with the chat. The mission's own escape clause ("single fullscreen chat surface with no side config panel") applies.
- `agent-detail.tsx`: Playground lives inside Radix `<TabsContent forceMount … data-[state=inactive]:hidden>` (L366→L395 after edit) with a controlled-tab unsaved-changes guard (requestTab/pendingTab, L101–129). A `ResizablePanelGroup` around tabs would fight the controlled-tab dirty-guard design and there is no genuine two-pane content to split.
- A prior wave added streaming behaviors (stop button, terminal-state guard, caret, aria-live) — refactoring the shell into panels would touch all of them for zero layout gain.

### HoverCard — SKIP
- `source-preview-sheet.tsx` chunk rows (L67–84): chunk text renders FULLY (`whitespace-pre-wrap text-xs … {c.content}`) — no `line-clamp`, no `truncate`, no `title` attribute on chunk content. Nothing is hidden behind a title attribute, so there is no "title-attribute-only chip" to replace.
- Only `title=` in the sheet: the copy icon `Button` (L77), paired with `aria-label` — a standard hover-text affordance on an icon button, not a truncated-content chip. Wrapping it in HoverCard would be the wrong primitive (tooltip job).
- `source-manager.tsx` (parent, NOT owned by 5-b): its `title=` attrs (L250, L262) are also aria-label-paired buttons (status filter), not content chips.
- A HoverCard over the `#{n}` chip or over already-fully-visible text would duplicate content and add portal/layout-shift risk — worse UX.

## Changes

### src/components/app/agents/agent-detail.tsx
- L13: added import `{ Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator } from "@/components/ui/breadcrumb"`.
- L189–215: breadcrumb inserted as first child of the header `<section>` (above the header flex row):
  - Parent = `t("nav.agents")` (reused core key; AR "الوكلاء" / EN "AI Agents"), `BreadcrumbLink asChild` → `<button type="button" onClick={() => navigate("agents")}>` — identical call to the back arrow (L217) and the mount-guard effect (L53), so the `agentDirty` unsaved-changes guard + URL `?view=` sync behave identically.
  - Page = agent name, `dir="auto"` (mirrors the h1), `max-w-40 truncate sm:max-w-72` for long names.
  - Touch target: `min-h-11` (44px) mobile; `sm:min-h-8` desktop with `-my` compensation so the header stays tight; focus ring `focus-visible:ring-[3px] focus-visible:ring-ring/50` matches button kit.
- Data contracts untouched; skeleton/error states unchanged (breadcrumb only renders in the loaded branch).

### src/lib/i18n/dicts/agents.ts
- L306 (ar.agents) + L609 (en.agents): one new key `breadcrumbLabel` (parity kept). Everything else reuses existing keys.

## i18n keys added
- `agents.breadcrumbLabel` — AR: `"مسار التنقل"` · EN: `"Breadcrumb"` (overrides the kit's hardcoded English `aria-label="breadcrumb"` via prop spread).

## RTL notes
- Kit `BreadcrumbSeparator` default chevron already ships `rtl:-scale-x-100` (ui/breadcrumb.tsx L78) — no custom children passed, so mirroring is inherited; no kit edit needed.
- `-ms-1` (logical) used on the parent button so the start-edge alignment flips in RTL.
- `dir="auto"` on the page item keeps Arabic/English agent names ordered correctly, same as the h1.

## Checks (real output)
- `bunx tsc --noEmit` → completed, no output (clean).
- `bunx eslint src/components/app/agents/playground.tsx src/components/app/agents/agent-detail.tsx src/components/app/agents/source-preview-sheet.tsx src/lib/i18n/dicts/agents.ts` → completed, no output (clean).
- Did not run dev/build/test per task rules.

## Gaps / risks
- The breadcrumb page item duplicates the h1 text visually (standard dashboard pattern; mission-mandated).
- Desktop parent-link hit area is 32px (sm:min-h-8) — pointer-precision acceptable; mobile is 44px.
- `aria-label="breadcrumb"` hardcode in the kit remains for any future usage that forgets the override.
- Resizable/HoverCard remain installed-but-unused in the agents domain — adoption may fit other domains (e.g., wizard chat↔steps), flagged for the wave owner rather than forced here.
