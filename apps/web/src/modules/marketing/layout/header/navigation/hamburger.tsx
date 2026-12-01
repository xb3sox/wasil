import { memo } from "react";

import { useTranslation } from "@workspace/i18n";
import { cn } from "@workspace/ui";
import { Button } from "@workspace/ui-web/button";

// CSS transitions on `d` instead of `motion`, which kept the animation library
// in every marketing page's first-load JS for one icon. Browsers that cannot
// transition `d` switch the shape instantly.
const Path = ({ className, ...props }: React.ComponentProps<"path">) => (
  <path
    fill="transparent"
    strokeWidth="2"
    strokeLinecap="round"
    className={cn(
      "stroke-foreground transition-[d,opacity] duration-300 ease-out motion-reduce:transition-none",
      className,
    )}
    {...props}
  />
);

interface HamburgerProps extends React.ComponentProps<typeof Button> {
  readonly open: boolean;
}

export const Hamburger = memo<HamburgerProps>(({ open, ...props }) => {
  const { t } = useTranslation("common");
  return (
    <Button variant="ghost" size="icon" {...props}>
      <span className="sr-only">
        {open ? t("close") : t("open")} {t("menu")}
      </span>
      <svg viewBox="0 0 22 20" className="size-5">
        <Path d={open ? "M 3 15.5 L 16 4" : "M 2 4 L 20 4"} />
        <Path
          d="M 2 10 L 20 10"
          className={cn("duration-100", open && "opacity-0")}
        />
        <Path d={open ? "M 3 4 L 16 16" : "M 2 16 L 20 16"} />
      </svg>
    </Button>
  );
});

Hamburger.displayName = "Hamburger";
