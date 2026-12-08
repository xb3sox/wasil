"use client";

import { useQuery } from "@tanstack/react-query";
import { useId, useState } from "react";

import { useTranslation } from "@workspace/i18n";
import { Badge } from "@workspace/ui-web/badge";
import { Button, buttonVariants } from "@workspace/ui-web/button";
import { Icons } from "@workspace/ui-web/icons";
import { Skeleton } from "@workspace/ui-web/skeleton";

import { pathsConfig } from "~/config/paths";
import { CopyValue } from "~/modules/common/records/copy-value";
import { formatDateTime } from "~/modules/common/records/format";
import { TurboLink as Link } from "~/modules/common/turbo-link";
import { formatRelativeTime } from "~/modules/inbox/lib/format";

import { appointments } from "../lib/api";
import {
  allowedActions,
  appointmentStatusVariant,
  effectiveTime,
  isAiReadTime,
  isConfirmedAppointment,
} from "../lib/state";

import type { AppointmentAction } from "../lib/state";
import type { AppointmentSummary } from "../lib/types";

/** `focusableWhenDisabled` keeps focus on a button that just became inert, but
 * the base button only styles the native `disabled` attribute. */
const disabledStyle =
  "data-disabled:pointer-events-none data-disabled:opacity-50";

export function AppointmentCard({
  appointment,
  organizationId,
  organizationSlug,
  agentName,
  busy,
  onAction,
}: {
  appointment: AppointmentSummary;
  organizationId: string;
  organizationSlug: string;
  agentName: string | undefined;
  busy: boolean;
  /** Direct actions (complete) and dialog actions both come through here. */
  onAction: (
    appointment: AppointmentSummary,
    action: AppointmentAction,
  ) => void;
}) {
  const { t, i18n } = useTranslation("dashboard");
  const [expanded, setExpanded] = useState(false);
  const headingId = useId();
  const detailsId = useId();
  const time = effectiveTime(appointment);
  const confirmed = isConfirmedAppointment(appointment.status);
  const aiRead = isAiReadTime(appointment);
  const allowed = allowedActions(appointment.status);
  const anyAllowed = Object.values(allowed).some(Boolean);

  return (
    <li>
      <article
        aria-labelledby={headingId}
        data-appointment-id={appointment.id}
        tabIndex={-1}
        className="bg-card focus-visible:outline-ring flex flex-col gap-3 rounded-lg border p-4 outline-none focus-visible:outline-2 focus-visible:outline-offset-2 sm:p-5"
      >
        <header className="flex items-start gap-3">
          <span
            aria-hidden
            className="bg-accent text-accent-foreground grid size-10 shrink-0 place-items-center rounded-lg"
          >
            <Icons.Calendar className="size-5" />
          </span>
          <div className="min-w-0 flex-1 self-center">
            <h3 id={headingId} className="text-base font-semibold break-words">
              <bdi>
                {appointment.service ??
                  (confirmed
                    ? t("appointments.untitledAppointment")
                    : t("appointments.untitledRequest"))}
              </bdi>
            </h3>
          </div>
          <Badge variant={appointmentStatusVariant(appointment.status)}>
            <span
              aria-hidden
              className="size-1.5 shrink-0 rounded-full bg-current"
            />
            {t(`appointments.status.${appointment.status}`)}
          </Badge>
        </header>

        {appointment.requestedTimeText ? (
          <figure className="bg-muted/60 flex flex-col gap-1 rounded-md p-3">
            <figcaption className="text-muted-foreground text-xs">
              {t("appointments.customerWords")}
            </figcaption>
            <blockquote className="border-s-2 ps-3 text-sm font-medium whitespace-pre-wrap">
              <bdi>{appointment.requestedTimeText}</bdi>
            </blockquote>
          </figure>
        ) : null}

        <div className="flex flex-col gap-1 text-sm">
          <div className="flex items-start gap-2">
            <Icons.Calendar
              aria-hidden
              className="text-muted-foreground mt-0.5 size-4 shrink-0"
            />
            {time ? (
              <div className="flex flex-col">
                <time dateTime={time} className="font-medium">
                  {formatDateTime(time, i18n.language, appointment.timezone)}
                </time>
                <span className="text-muted-foreground text-xs">
                  {appointment.confirmedAt
                    ? t("appointments.timeKind.confirmed")
                    : aiRead
                      ? t("appointments.timeKind.aiRead")
                      : t("appointments.timeKind.requested")}
                  {" · "}
                  <bdi dir="ltr">{appointment.timezone}</bdi>
                </span>
              </div>
            ) : (
              <span className="font-medium">
                {t("appointments.timeNotSpecified")}
              </span>
            )}
          </div>
        </div>

        <div className="text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1 border-t pt-3 text-xs">
          {agentName ? <bdi>{agentName}</bdi> : null}
          <time dateTime={appointment.createdAt}>
            {t("appointments.received", {
              time: formatRelativeTime(appointment.createdAt, i18n.language),
            })}
          </time>
        </div>

        {anyAllowed ? (
          <div
            role="group"
            aria-label={t("appointments.actionsLabel")}
            className="-mx-1 flex flex-wrap gap-2 px-1"
          >
            {(
              [
                ["confirm", Icons.CircleCheck, "default"],
                ["reschedule", Icons.ClockFading, "outline"],
                ["reject", Icons.CircleX, "outline"],
                ["cancel", Icons.Ban, "outline"],
                ["complete", Icons.Check, "outline"],
              ] as const
            ).map(([action, Icon, variant]) => (
              <Button
                key={action}
                data-focus-key={action}
                size="sm"
                variant={variant}
                focusableWhenDisabled
                className={disabledStyle}
                disabled={busy || !allowed[action]}
                onClick={() => onAction(appointment, action)}
              >
                <Icon aria-hidden />
                {t(`appointments.actions.${action}`)}
              </Button>
            ))}
          </div>
        ) : null}

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="ghost"
            size="sm"
            aria-expanded={expanded}
            data-focus-key="details"
            aria-controls={detailsId}
            onClick={() => setExpanded((open) => !open)}
          >
            {expanded ? (
              <Icons.ChevronUp aria-hidden />
            ) : (
              <Icons.ChevronDown aria-hidden />
            )}
            {t("appointments.details")}
          </Button>
          <Link
            href={pathsConfig.dashboard
              .organization(organizationSlug)
              .inbox.conversation(appointment.conversationId)}
            data-focus-key="conversation"
            className={buttonVariants({ variant: "ghost", size: "sm" })}
          >
            <Icons.MessageCircle aria-hidden />
            {t("appointments.openConversation")}
          </Link>
        </div>

        <div id={detailsId} hidden={!expanded}>
          {expanded ? (
            <AppointmentDetails
              organizationId={organizationId}
              appointment={appointment}
            />
          ) : null}
        </div>
      </article>
    </li>
  );
}

/** The visitor's contact details and notes; loaded only when opened. */
function AppointmentDetails({
  organizationId,
  appointment,
}: {
  organizationId: string;
  appointment: AppointmentSummary;
}) {
  const { t } = useTranslation("dashboard");
  const query = useQuery(
    appointments.queries.detail(organizationId, appointment.id),
  );

  if (query.isError) {
    return (
      <div className="flex items-center gap-2 text-sm">
        <div className="flex flex-col gap-0.5">
          <span>{t("appointments.detailsError")}</span>
          <span className="text-muted-foreground">{t("loadError.fix")}</span>
        </div>
        <Button
          size="sm"
          variant="outline"
          onClick={() => void query.refetch()}
        >
          {t("records.retry")}
        </Button>
      </div>
    );
  }
  if (!query.data) {
    return (
      <div role="status" aria-label={t("records.loading")}>
        <Skeleton className="h-16 w-full" />
      </div>
    );
  }

  const contact = query.data.contact;
  const notes = query.data.notes;
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 border-t pt-3 text-sm">
      <dt className="text-muted-foreground">{t("appointments.contact")}</dt>
      <dd className="min-w-0">
        {contact?.name ? <bdi>{contact.name}</bdi> : null}
        {!contact?.name && !contact?.phone && !contact?.email ? (
          <span className="text-muted-foreground">
            {t("records.notProvided")}
          </span>
        ) : null}
      </dd>
      {contact?.phone ? (
        <>
          <dt className="text-muted-foreground">{t("leads.fields.phone")}</dt>
          <dd className="min-w-0">
            <CopyValue value={contact.phone} label={t("leads.fields.phone")} />
          </dd>
        </>
      ) : null}
      {contact?.email ? (
        <>
          <dt className="text-muted-foreground">{t("leads.fields.email")}</dt>
          <dd className="min-w-0">
            <CopyValue value={contact.email} label={t("leads.fields.email")} />
          </dd>
        </>
      ) : null}
      {notes ? (
        <>
          <dt className="text-muted-foreground">{t("appointments.notes")}</dt>
          <dd className="min-w-0 whitespace-pre-wrap">
            <bdi>{notes}</bdi>
          </dd>
        </>
      ) : null}
    </dl>
  );
}
