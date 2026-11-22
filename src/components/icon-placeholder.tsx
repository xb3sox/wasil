import * as React from "react";
import { icons, type LucideProps } from "lucide-react";

/**
 * Efferd registry scaffold shim: resolves the `lucide` icon name to a real
 * Lucide component. Reference-only — when adapting efferd blocks, replace
 * usages with direct Lucide imports (this file pulls the full icon map and
 * must never be imported from a shipped route).
 */
type IconPlaceholderProps = Omit<React.ComponentProps<"svg">, "fill"> & {
  hugeicons?: string;
  lucide?: string;
  phosphor?: string;
  remixicon?: string;
  tabler?: string;
};

const iconMap = icons as unknown as Record<string, React.ComponentType<LucideProps>>;

export function IconPlaceholder({ lucide, ...props }: IconPlaceholderProps) {
  const Component = (lucide && iconMap[lucide]) || null;
  if (!Component) return null;
  return <Component {...props} />;
}
