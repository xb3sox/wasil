# Chat widget

TypeScript source for `apps/web/public/widget.js`, the script customers embed.

```html
<script
  src="https://APP_ORIGIN/widget.js"
  data-agent-id="AGENT_ID"
  defer
></script>
```

| Attribute (optional) | Values                  | Default                                                   |
| -------------------- | ----------------------- | --------------------------------------------------------- |
| `data-lang`          | `ar`, `en`              | host page `<html lang>`, then browser language, then `ar` |
| `data-theme`         | `light`, `dark`, `auto` | `auto` (follows `prefers-color-scheme`)                   |
| `data-host`          | API origin              | the script's own origin                                   |

`window.RellumaWidgetConfig = { agentId, host, lang, theme }` works too (the
attributes win). The agent's `branding` from `/api/widget/:id/config` sets the
launcher side (`bottom-left` = inline start, so it mirrors in RTL), the brand
colour (text colour is picked for contrast) and the "Powered by" line.

## Build

```sh
pnpm widget:build   # or: pnpm --filter web build:widget
```

esbuild bundles and minifies `src/index.ts`; `src/styles.css` is minified and
inlined. The script fails if the output is over **20 KB gzip** and prints the
measured size. CI rebuilds and fails when the committed `public/widget.js`
differs from the source, so always commit both.

## Design notes

- **Isolation:** an _open_ shadow root on a fixed, zero-size host element.
  The shadow boundary is what blocks host CSS; closing it would only hide the
  tree from assistive tech tooling and tests. `:host { all: initial !important }`
  resets inherited styles (`direction` is not reset by `all`, so the widget
  sets `dir` on its own root). Only `px` units are used, so a host root font
  size cannot scale the widget.
- **Strict CSP friendly:** no `eval`, no inline handlers, no `innerHTML`.
  Styles go in a constructed stylesheet (`adoptedStyleSheets`), with a single
  `<style>` in the shadow root as the fallback. Inline sizes use the CSSOM.
  No fonts or third-party requests: only the configured API origin.
- **Loading:** the config request runs when the browser is idle; nothing else
  runs and the panel is not built until the launcher is clicked.
- **Messages:** the limited markdown the agent returns is built as DOM nodes;
  links are `http`, `https`, `mailto` or `tel` only, with
  `rel="noopener noreferrer" target="_blank"`. Every block has `dir="auto"` and
  bubbles use `unicode-bidi: isolate` for mixed Arabic/English/numbers.
- **Session:** conversation id and visitor token in `localStorage`
  (`relluma_session_<agentId>`), dropped after 30 idle days or when the server
  answers 401/404. Staff replies arrive by polling the messages endpoint only
  while the panel is open and visible (5 s, backing off to 30 s; 10 s while
  a teammate is asked for or answering). The banner follows the
  conversation status: `waiting` (a teammate was asked for), `human_handling`
  / `escalated` (a teammate answers).
- **CSAT:** once the team resolves the conversation (`closed`), the panel asks
  "Did we help?" with two `aria-pressed` buttons; the answer is stored on the
  conversation (`POST …/conversations/:id/csat`) and comes back on reload.

## Contrast (WCAG 2, tokens from `docs/BRAND.md`)

| Pair                             | Light | Dark  |
| -------------------------------- | ----- | ----- |
| Text on page background          | 15.90 | 15.65 |
| Text on assistant bubble         | 15.16 | 13.30 |
| Text on staff bubble             | 14.25 | 11.32 |
| Button text on teal (user, send) | 5.72  | 7.89  |
| Muted text on card (footer)      | 5.75  | 5.96  |
| Muted text on assistant bubble   | 5.24  | 5.51  |
| Warning banner text on card      | 5.66  | 7.59  |
| Error text on card               | 5.32  | 5.51  |
| Focus ring (teal) on card        | 5.98  | 7.25  |
| Selected rating (accent fill)    | 9.42  | 9.60  |
