// Fixed-light chrome palette (DS-13) — the share page is a DELIBERATE
// fixed-light surface (it renders on arbitrary merchant sites with no
// dashboard theme context), so app tokens are intentionally not used here.
// The values live in this one object instead of scattered gray and emerald
// literals, keeping the documented exception auditable. The merchant brand
// color stays inline (config.color — server-validated hex).
export const CHROME = {
  pageBg: "bg-[#f6f7f8]",
  surface: "bg-white",
  surfaceTranslucent: "bg-white/70",
  heading: "text-gray-900",
  body: "text-gray-700",
  secondary: "text-gray-600",
  muted: "text-gray-500",
  placeholder: "text-gray-400",
  border: "border-gray-200",
  fieldBg: "bg-gray-50",
  fieldFocus: "focus:border-gray-300",
  online: "bg-emerald-500",
  hover: "hover:bg-black/5",
  hoverSecondary: "hover:text-gray-600",
  /** Chrome text-buttons deepen to gray-700 on hover (was a stray literal). */
  hoverMuted: "hover:text-gray-700",
  error: "text-red-600",
  onBrand: "text-white",
  focusSurface: "focus:bg-white",
  focusHeading: "focus:text-gray-900",
} as const;
