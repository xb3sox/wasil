"use client";

import { useQuery } from "@tanstack/react-query";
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
import { TurboLink as Link } from "~/modules/common/turbo-link";

import { appointments } from "../lib/api";
import {
  appointmentStatusVariant,
  effectiveTime,
  isAiReadTime,
  isConfirmedAppointment,
  overflowActions,
  primaryAction,
} from "../lib/state";

import type { AppointmentAction } from "../lib/state";
import type { AppointmentSummary } from "../lib/types";

/** `focusableWhenDisabled` keeps focus on a button that just became inert, but
 * the base button only styles the native `disabled` attribute. */
const disabledStyle =
  "data-disabled:pointer-events-none data-disabled:opacity-50";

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
  const [expanded, setExpanded] = useState(false);
  const headingId = useId();
  const detailsId = useId();
  const time = effectiveTime(appointment);
  const confirmed = isConfirmedAppointment(appointment.status);
  const aiRead = isAiReadTime(appointment);
  const primary = primaryAction(appointment.status);
  const timeKind = appointment.confirmedAt
    ? t("appointments.timeKind.confirmed")
    : aiRead
      ? t("appointments.timeKind.aiRead")
      : t("appointments.timeKind.requested");
  const conversationHref = pathsConfig.dashboard
    .organization(organizationSlug)
    .inbox.conversation(appointment.conversationId);

  // The overflow menu: the staff actions that are not the inline primary,
  // then the source conversation — always reachable (#289).
  const overflow = overflowActions(appointment.status);

  const title =
    appointment.service ??
    (confirmed
      ? t("appointments.untitledAppointment")
      : t("appointments.untitledRequest"));

  return (
    <li>
      {/* The article holds the row and its details, so the view's focus
          restore (`[data-appointment-id]`) also covers the details' controls. */}
      <article
        aria-labelledby={headingId}
        data-appointment-id={appointment.id}
        tabIndex={-1}
        className="bg-card focus-visible:outline-ring rounded-lg border outline-none focus-visible:outline-2 focus-visible:outline-offset-2"
      >
        {/* Row height stays ≤ 56px at desktop widths (#289): two text lines,
            a 32px action and 6px block padding. */}
        <div className="flex flex-col gap-2 p-3 sm:flex-row sm:items-center sm:gap-4 sm:px-4 sm:py-1.5">
          {/* Time block: the slot (or the missing one), with its kind. */}
          <div className="flex w-full min-w-0 shrink-0 flex-col sm:w-52">
            {time ? (
              <>
                <time
                  dateTime={time}
                  className="truncate text-sm font-semibold tabular-nums"
                >
                  {formatDateTime(time, i18n.language, appointment.timezone)}
                </time>
                {/* One line: the full hint stays reachable as a tooltip. */}
                <span
                  title={timeKind}
                  className="text-muted-foreground text-2xs truncate"
                >
                  {timeKind}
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
                <bdi>
                  {appointment.contactName ?? t("appointments.customer")}
                </bdi>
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
            {primary ? (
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
            {/* A real disclosure: its state is announced via aria-expanded. */}
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label={t("appointments.details")}
              aria-expanded={expanded}
              aria-controls={detailsId}
              data-focus-key="details"
              onClick={() => setExpanded((open) => !open)}
            >
              {expanded ? (
                <Icons.ChevronUp aria-hidden />
              ) : (
                <Icons.ChevronDown aria-hidden />
              )}
            </Button>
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
                {overflow.map((action) => (
                  <DropdownMenuItem
                    key={action}
                    onClick={() => onAction(appointment, action)}
                  >
                    <ActionIcon action={action} />
                    {t(`appointments.actions.${action}`)}
                  </DropdownMenuItem>
                ))}
                {overflow.length > 0 ? <DropdownMenuSeparator /> : null}
                <DropdownMenuItem
                  render={
                    <Link href={conversationHref}>
                      <Icons.MessageCircle aria-hidden />
                      {t("appointments.openConversation")}
                    </Link>
                  }
                />
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>

        {/* Details: the customer's own words, contact and notes (#289),
            loaded only when opened. */}
        <div id={detailsId} hidden={!expanded} className="px-3 pb-3 sm:px-4">
          {expanded ? (
            <AppointmentDetails
              organizationId={organizationId}
              appointment={appointment}
              conversationHref={conversationHref}
            />
          ) : null}
        </div>
      </article>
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
    <div className="bg-muted/50 flex flex-col gap-3 rounded-md p-3">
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
            <dt className="text-muted-foreground">{t("leads.fields.phone")}</dt>
            <dd className="min-w-0">
              <CopyValue
                value={contact.phone}
                label={t("leads.fields.phone")}
              />
            </dd>
          </>
        ) : null}
        {contact?.email ? (
          <>
            <dt className="text-muted-foreground">{t("leads.fields.email")}</dt>
            <dd className="min-w-0">
              <CopyValue
                value={contact.email}
                label={t("leads.fields.email")}
              />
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
      <Link
        href={conversationHref}
        data-focus-key="conversation"
        className="text-primary self-start text-sm hover:underline"
      >
        {t("appointments.openConversation")}
      </Link>
    </div>
  );
}
