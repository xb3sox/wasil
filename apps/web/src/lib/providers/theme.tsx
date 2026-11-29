"use client";

import { ThemeProvider as NextThemeProvider } from "next-themes";
import { memo, useEffect } from "react";
import { create } from "zustand";
import { persist } from "zustand/middleware";

import { ThemeFont, ThemeRadius, THEME_RADIUS_VALUES } from "@workspace/ui";

import { appConfig } from "~/config/app";

import type { ThemeConfig } from "@workspace/ui";

export const useThemeConfig = create<{
  config: Omit<ThemeConfig, "mode">;
  setConfig: (config: Omit<ThemeConfig, "mode">) => void;
}>()(
  persist(
    (set) => ({
      config: appConfig.theme,
      setConfig: (config) => set({ config }),
    }),
    {
      name: "theme-config",
      // v1: the colour presets and the serif font were removed. Keep a stored
      // radius or font that still exists; everything else takes the default.
      version: 1,
      migrate: (persisted) => {
        const stored = (persisted as { config?: Partial<ThemeConfig> } | null)
          ?.config;
        const radius = Object.values(ThemeRadius).find(
          (value) => value === stored?.radius,
        );
        const font = Object.values(ThemeFont).find(
          (value) => value === stored?.font,
        );

        return {
          config: {
            ...appConfig.theme,
            radius: radius ?? appConfig.theme.radius,
            font: font ?? appConfig.theme.font,
          },
        };
      },
    },
  ),
);

interface ThemeProviderProps {
  readonly children: React.ReactNode;
  readonly nonce?: string;
}

export const ThemeProvider = memo<ThemeProviderProps>(({ children, nonce }) => {
  const config = useThemeConfig((s) => s.config);

  useEffect(() => {
    document.documentElement.dataset.theme = config.color;
  }, [config.color]);

  useEffect(() => {
    document.documentElement.style.setProperty(
      "--radius",
      THEME_RADIUS_VALUES[config.radius ?? ThemeRadius.MEDIUM],
    );
  }, [config.radius]);

  useEffect(() => {
    if (config.font === ThemeFont.SANS) {
      document.documentElement.style.removeProperty("--font-sans");
      return;
    }

    document.documentElement.style.setProperty(
      "--font-sans",
      `var(--font-${config.font})`,
    );
  }, [config.font]);

  return (
    <NextThemeProvider
      attribute="class"
      defaultTheme={appConfig.theme.mode}
      enableSystem
      disableTransitionOnChange
      nonce={nonce}
      // React 19 + next-themes: https://github.com/pacocoursey/next-themes/issues/387
      scriptProps={
        typeof window === "undefined"
          ? undefined
          : ({ type: "application/json" } as const)
      }
    >
      {children}
    </NextThemeProvider>
  );
});

ThemeProvider.displayName = "ThemeProvider";
