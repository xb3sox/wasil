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
  /** Field placeholder tone — shared by the composer + CSAT-note textarea. */
  fieldPlaceholder: "placeholder:text-gray-500",
  /** Secondary-field focus ring (the composer rings in the merchant color). */
  fieldRing: "focus:ring-2 focus:ring-gray-200",
  online: "bg-emerald-500",
  hover: "hover:bg-black/5",
  hoverSecondary: "hover:text-gray-600",
  /** Chrome text-buttons deepen to gray-700 on hover (was a stray literal). */
  hoverMuted: "hover:text-gray-700",
  error: "text-red-600",
  /** WAVE-D: poller-death strip (live updates paused). Fixed-light exception
   *  like the rest of this palette — amber is hardcoded here (no app tokens)
   *  so the strip reads on the always-white share surface. */
  warning: "text-amber-700 bg-amber-50 border-amber-200",
  /** The strip's Reconnect CTA — same amber set, white surface (was inline
   *  literals scattered in chat-composer). */
  warningButton:
    "border-amber-200 bg-white text-amber-700 hover:bg-amber-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400",
  onBrand: "text-white",
  focusSurface: "focus:bg-white",
  focusHeading: "focus:text-gray-900",
  /* Raw values (not classes) for chat-client's inline-style color-mix guard:
     the hairline fallback for near-white merchant colors, and the dark mix
     base that keeps white text legible on light brand surfaces. Kept here so
     every fixed-light literal on this surface stays in one auditable object. */
  assistantHairline: "#e5e7eb",
  brandDarkMix: "#111827",
} as const;
