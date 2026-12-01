"use client";

import { useTheme } from "next-themes";
import dynamic from "next/dynamic";
import { useCallback, useState } from "react";

import { useTranslation } from "@workspace/i18n";
import { Button } from "@workspace/ui-web/button";
import { Icons } from "@workspace/ui-web/icons";
import { useThemeModeShortcut } from "@workspace/ui-web/theme";

import { appConfig } from "~/config/app";
import { useThemeConfig } from "~/lib/providers/theme";

import type { ThemeConfig, ThemeMode } from "@workspace/ui";

const loadPanel = () => import("./theme-panel");

const ThemePanel = dynamic(() => loadPanel().then((mod) => mod.ThemePanel), {
  ssr: false,
  loading: () => <Trigger aria-busy />,
});

const Trigger = (props: React.ComponentProps<typeof Button>) => {
  const { t } = useTranslation("common");
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label={t("theme.customization.label")}
      {...props}
    >
      <Icons.PaintBucket className="text-primary size-5" />
    </Button>
  );
};

const ThemeControls = () => {
  const { config, setConfig } = useThemeConfig();
  const { setTheme, theme } = useTheme();
  // null until first opened: the panel (popover/drawer, sliders) loads then.
  const [open, setOpen] = useState<boolean | null>(null);

  const onChange = useCallback(
    (config: ThemeConfig) => {
      setConfig(config);
      setTheme(config.mode);
    },
    [setConfig, setTheme],
  );

  useThemeModeShortcut(
    {
      ...config,
      mode: (theme as ThemeMode | undefined) ?? appConfig.theme.mode,
    },
    onChange,
  );

  if (open === null) {
    return (
      <Trigger
        onClick={() => setOpen(true)}
        onFocus={() => void loadPanel()}
        onPointerEnter={() => void loadPanel()}
      />
    );
  }

  return <ThemePanel open={open} onOpenChange={setOpen} render={<Trigger />} />;
};

export { ThemeControls };
