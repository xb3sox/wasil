"use client";

import { useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";

import { useTranslation } from "@workspace/i18n";
import { Badge } from "@workspace/ui-web/badge";
import { Button } from "@workspace/ui-web/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@workspace/ui-web/dropdown-menu";
import { Icons } from "@workspace/ui-web/icons";

import { pathsConfig } from "~/config/paths";
import { CopyValue } from "~/modules/common/records/copy-value";
import { formatDateTime } from "~/modules/common/records/format";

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

/** The row's inline primary action per status (the forward move): confirm a
 * request, complete a confirmed slot. Everything else folds into the overflow
 * menu (#289). */
const PRIMARY_BY_STATUS: Partial<
  Record<AppointmentSummary["status"], AppointmentAction>
> = {
  requested: "confirm",
  rescheduled: "confirm",
  confirmed: "complete",
};

/** Staff actions in display order, icons included. */
const ACTION_ORDER = [
  "confirm",
  "reschedule",
  "reject",
  "cancel",
  "complete",
] as const satisfies readonly AppointmentAction[];

export function AppointmentRow({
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
  const router = useRouter();
  const [expanded, setExpanded] = useState(false);
  const headingId = useId();
  const time = effectiveTime(appointment);
  const confirmed = isConfirmedAppointment(appointment.status);
  const aiRead = isAiReadTime(appointment);
  const allowed = allowedActions(appointment.status);
  const primary = PRIMARY_BY_STATUS[appointment.status];
  const primaryAllowed = primary != null && allowed[primary];
  const conversationHref = pathsConfig.dashboard
    .organization(organizationSlug)
    .inbox.conversation(appointment.conversationId);

  // The overflow menu: the staff actions that are not the inline primary,
  // then details and the source conversation — always reachable (#289).
  const overflowActions = ACTION_ORDER.filter(
    (action) => allowed[action] && action !== primary,
  );

  const title =
    appointment.service ??
    (confirmed
      ? t("appointments.untitledAppointment")
      : t("appointments.untitledRequest"));

  return (
    <li>
      <article
        aria-labelledby={headingId}
        data-appointment-id={appointment.id}
        tabIndex={-1}
        className="bg-card focus-visible:outline-ring flex flex-col gap-2 rounded-lg border p-3 outline-none focus-visible:outline-2 focus-visible:outline-offset-2 sm:flex-row sm:items-center sm:gap-4 sm:p-4"
      >
        {/* Time block: the slot (or the missing one), with its kind. */}
        <div className="flex w-full shrink-0 flex-col sm:w-44">
          {time ? (
            <>
              <time
                dateTime={time}
                className="text-sm font-semibold tabular-nums"
              >
                {formatDateTime(time, i18n.language, appointment.timezone)}
              </time>
              <span className="text-muted-foreground text-2xs">
                {appointment.confirmedAt
                  ? t("appointments.timeKind.confirmed")
                  : aiRead
                    ? t("appointments.timeKind.aiRead")
                    : t("appointments.timeKind.requested")}
                {" · "}
                <bdi dir="ltr">{appointment.timezone}</bdi>
              </span>
            </>
          ) : (
            <span className="text-muted-foreground text-sm">
              {t("appointments.timeNotSpecified")}
            </span>
          )}
        </div>

        {/* Main: customer, service, status. */}
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h3
              id={headingId}
              className="min-w-0 truncate text-sm font-semibold"
            >
              <bdi>{appointment.contactName ?? t("appointments.customer")}</bdi>
            </h3>
            <Badge
              variant={appointmentStatusVariant(appointment.status)}
              className="shrink-0"
            >
              <span
                aria-hidden
                className="size-1.5 shrink-0 rounded-full bg-current"
              />
              {t(`appointments.status.${appointment.status}`)}
            </Badge>
          </div>
          <p className="text-muted-foreground truncate text-sm">
            <bdi>{title}</bdi>
            {agentName ? (
              <>
                {" · "}
                <bdi>{agentName}</bdi>
              </>
            ) : null}
          </p>
        </div>

        {/* One primary action plus an overflow menu (#289). */}
        <div
          role="group"
          aria-label={t("appointments.actionsLabel")}
          className="flex shrink-0 items-center gap-1.5"
        >
          {primaryAllowed && primary ? (
            <Button
              data-focus-key={primary}
              size="sm"
              variant="default"
              focusableWhenDisabled
              className={disabledStyle}
              disabled={busy}
              onClick={() => onAction(appointment, primary)}
            >
              <ActionIcon action={primary} />
              {t(`appointments.actions.${primary}`)}
            </Button>
          ) : null}
          <DropdownMenu>
            <DropdownMenuTrigger
              data-focus-key="overflow"
              render={
                <Button
                  size="icon-sm"
                  variant="outline"
                  aria-label={t("appointments.actionsLabel")}
                  disabled={busy}
                >
                  <Icons.Ellipsis aria-hidden className="size-4" />
                </Button>
              }
            />
            <DropdownMenuContent align="end" className="w-48">
              {overflowActions.map((action) => (
                <DropdownMenuItem
                  key={action}
                  onClick={() => onAction(appointment, action)}
                >
                  <ActionIcon action={action} />
                  {t(`appointments.actions.${action}`)}
                </DropdownMenuItem>
              ))}
              {overflowActions.length > 0 ? <DropdownMenuSeparator /> : null}
              <DropdownMenuItem onClick={() => setExpanded((open) => !open)}>
                {expanded ? (
                  <Icons.ChevronUp aria-hidden />
                ) : (
                  <Icons.ChevronDown aria-hidden />
                )}
                {t("appointments.details")}
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => router.push(conversationHref)}
              >
                <Icons.MessageCircle aria-hidden />
                {t("appointments.openConversation")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </article>

      {/* Details: the customer's own words, contact and notes (#289: moved
          out of the row into this expandable zone). */}
      {expanded ? (
        <AppointmentDetails
          organizationId={organizationId}
          appointment={appointment}
          conversationHref={conversationHref}
        />
      ) : null}
    </li>
  );
}

function ActionIcon({ action }: { action: AppointmentAction }) {
  const Icon = {
    confirm: Icons.CircleCheck,
    reschedule: Icons.ClockFading,
    reject: Icons.CircleX,
    cancel: Icons.Ban,
    complete: Icons.Check,
  }[action];
  return <Icon aria-hidden />;
}

/** The visitor's contact details and notes; loaded only when opened. */
function AppointmentDetails({
  organizationId,
  appointment,
  conversationHref,
}: {
  organizationId: string;
  appointment: AppointmentSummary;
  conversationHref: string;
}) {
  const { t } = useTranslation("dashboard");
  const query = useQuery(
    appointments.queries.detail(organizationId, appointment.id),
  );

  if (query.isError) {
    return (
      <div className="bg-muted/50 mt-1 flex items-center gap-2 rounded-md p-3 text-sm">
        <span>{t("appointments.detailsError")}</span>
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

  const contact = query.data?.contact;
  const notes = query.data?.notes;
  return (
    <div className="bg-muted/50 mt-1 flex flex-col gap-3 rounded-md p-3">
      {appointment.requestedTimeText ? (
        <figure className="flex flex-col gap-1">
          <figcaption className="text-muted-foreground text-2xs">
            {t("appointments.customerWords")}
          </figcaption>
          <blockquote className="text-sm font-medium whitespace-pre-wrap">
            <bdi>{appointment.requestedTimeText}</bdi>
          </blockquote>
        </figure>
      ) : null}
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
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
            <dt className="text-muted-foreground">
              {t("leads.fields.phone")}
            </dt>
            <dd className="min-w-0">
              <CopyValue value={contact.phone} label={t("leads.fields.phone")} />
            </dd>
          </>
        ) : null}
        {contact?.email ? (
          <>
            <dt className="text-muted-foreground">
              {t("leads.fields.email")}
            </dt>
            <dd className="min-w-0">
              <CopyValue value={contact.email} label={t("leads.fields.email")} />
            </dd>
          </>
        ) : null}
        {notes ? (
          <>
            <dt className="text-muted-foreground">
              {t("appointments.notes")}
            </dt>
            <dd className="min-w-0 whitespace-pre-wrap">
              <bdi>{notes}</bdi>
            </dd>
          </>
        ) : null}
      </dl>
      <a
        href={conversationHref}
        data-focus-key="conversation"
        className="text-primary hover:underline text-sm self-start"
      >
        {t("appointments.openConversation")}
      </a>
    </div>
  );
}
