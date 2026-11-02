import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/**
 * Strict client-side URL validation — replaces the duplicated "has a dot"
 * heuristic (agent-wizard + source-manager) that accepted "a.b" and only
 * rejected "https://" by accident. The server still re-validates.
 */
export function isValidHttpUrl(value: string): boolean {
  try {
    const u = new URL(value);
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}
