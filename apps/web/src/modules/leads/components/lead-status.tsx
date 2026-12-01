import { useTranslation } from "@workspace/i18n";
import { Badge } from "@workspace/ui-web/badge";

import { leadStatusVariant } from "../lib/state";

import type { LeadStatus } from "../lib/state";

export function LeadStatusBadge({ status }: { status: LeadStatus }) {
  const { t } = useTranslation("dashboard");
  return (
    <Badge variant={leadStatusVariant(status)}>
      <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-current" />
      {t(`leads.status.${status}`)}
    </Badge>
  );
}
