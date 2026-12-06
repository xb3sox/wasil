"use client";

import { useQuery } from "@tanstack/react-query";
import { useId } from "react";

import { useTranslation } from "@workspace/i18n";
import { Label } from "@workspace/ui-web/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@workspace/ui-web/select";
import { Skeleton } from "@workspace/ui-web/skeleton";

import { leads } from "~/modules/leads/lib/api";
import { LEAD_STATUSES } from "~/modules/leads/lib/state";
import { useLeadUpdate } from "~/modules/leads/lib/use-lead-update";

/**
 * The lead status of the open conversation, editable in place. Nothing shows
 * when the conversation has no lead (or it cannot be loaded): the rest of the
 * panel stays usable.
 */
export function ContactLeadStatus({
  organizationId,
  conversationId,
}: {
  organizationId: string;
  conversationId: string;
}) {
  const { t } = useTranslation("dashboard");
  const id = useId();
  const query = useQuery(
    leads.queries.forConversation(organizationId, conversationId),
  );
  const update = useLeadUpdate(organizationId);
  const lead = query.data;

  if (query.isPending) {
    return <Skeleton className="h-9 w-full" />;
  }
  if (!lead) return null;

  const pendingStatus = update.isPending
    ? update.variables.patch.status
    : undefined;
  const status = pendingStatus ?? lead.status;
  const items = LEAD_STATUSES.map((value) => ({
    value,
    label: t(`leads.status.${value}`),
  }));

  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id} className="text-muted-foreground text-xs">
        {t("inbox.contact.leadStatus")}
      </Label>
      <Select
        items={items}
        value={status}
        disabled={update.isPending}
        onValueChange={(next) => {
          if (!next || next === lead.status) return;
          update.mutate({
            organizationId,
            leadId: lead.id,
            patch: { status: next },
          });
        }}
      >
        <SelectTrigger id={id} size="sm" className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent align="start">
          {items.map((item) => (
            <SelectItem key={item.value} value={item.value}>
              {item.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
