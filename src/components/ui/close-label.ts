"use client";
import * as React from "react";

/**
 * Localized sr-only label for the built-in close (X) buttons of Dialog/Sheet.
 * Stock shadcn hardcodes English "Close", which screen readers announce inside
 * the Arabic UI. The i18n bridge in app-root provides the localized string;
 * the English fallback keeps standalone usage correct.
 */
export const CloseLabelContext = React.createContext<string>("Close");

export function useCloseLabel(): string {
  return React.useContext(CloseLabelContext);
}
