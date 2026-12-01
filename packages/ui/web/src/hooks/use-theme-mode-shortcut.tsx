import { useCallback } from "react";

import { ThemeMode } from "@workspace/ui";

import { useThemeKeyboardShortcut } from "#hooks/use-theme-keyboard-shortcut";

import type { ThemeConfig } from "@workspace/ui";

const getResolvedThemeMode = (mode: ThemeMode) => {
  if (mode === ThemeMode.SYSTEM) {
    return window.matchMedia("(prefers-color-scheme: dark)").matches
      ? ThemeMode.DARK
      : ThemeMode.LIGHT;
  }

  return mode;
};

/** Toggles light/dark with the "t" key. */
export const useThemeModeShortcut = (
  config: ThemeConfig,
  onChange: (config: ThemeConfig) => void,
) => {
  const toggleMode = useCallback(() => {
    const resolvedMode = getResolvedThemeMode(config.mode);

    onChange({
      ...config,
      mode: resolvedMode === ThemeMode.DARK ? ThemeMode.LIGHT : ThemeMode.DARK,
    });
  }, [config, onChange]);

  useThemeKeyboardShortcut(toggleMode);
};
