import { useTranslation } from "@workspace/i18n";
import { cn } from "@workspace/ui";

import { Icons } from "#components/icons";

interface SpinnerProps extends React.ComponentProps<"svg"> {
  /** Screen-reader text; defaults to the localized "Loading". */
  readonly label?: string;
}

function Spinner({ className, label, ...props }: SpinnerProps) {
  const { t } = useTranslation("common");
  return (
    <span role="status" className="inline-flex shrink-0">
      <Icons.Loader2
        aria-hidden
        className={cn("size-4 animate-spin", className)}
        {...props}
      />
      <span className="sr-only">{label ?? t("loading")}</span>
    </span>
  );
}

export { Spinner };
