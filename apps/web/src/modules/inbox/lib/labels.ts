/**
 * Label colours are design-token names (the API accepts exactly these).
 * Classes are spelled out so Tailwind sees them; nothing is interpolated.
 */
export const LABEL_COLORS = [
  "primary",
  "success",
  "warning",
  "destructive",
  "chart-1",
  "chart-2",
  "chart-3",
  "chart-4",
  "chart-5",
] as const;
export type LabelColor = (typeof LABEL_COLORS)[number];

const DOT_CLASS: Record<LabelColor, string> = {
  primary: "bg-primary",
  success: "bg-success",
  warning: "bg-warning",
  destructive: "bg-destructive",
  "chart-1": "bg-chart-1",
  "chart-2": "bg-chart-2",
  "chart-3": "bg-chart-3",
  "chart-4": "bg-chart-4",
  "chart-5": "bg-chart-5",
};

export function isLabelColor(color: string): color is LabelColor {
  return Object.hasOwn(DOT_CLASS, color);
}

/** Background class of a label's colour dot; unknown values fall back to primary. */
export function labelDotClass(color: string): string {
  return isLabelColor(color) ? DOT_CLASS[color] : DOT_CLASS.primary;
}

/** The workspace's role may manage labels and canned replies (API: admin and up). */
export function canManageInbox(role: string | undefined | null): boolean {
  return role === "admin" || role === "owner";
}
