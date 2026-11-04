// Single source of truth for the widget brand color — was duplicated as a
// string literal in 7 places (agent color picker, server fallbacks, API
// defaults, theme-color) and drifted-prone.

export const WIDGET_DEFAULT_COLOR = "#0f766e";

/** Color swatches offered in the agent widget config — default first. */
export const WIDGET_PALETTE: string[] = [
  WIDGET_DEFAULT_COLOR,
  "#059669",
  "#d97706",
  "#e11d48",
  "#475569",
  "#7c3aed",
];
