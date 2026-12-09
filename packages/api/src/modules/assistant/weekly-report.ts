/**
 * The weekly email report (issue #512), run by the worker: every owner and
 * admin who has not turned it off gets last week's numbers for each of
 * their workspaces (volume, resolution rate, handoffs, unanswered answers,
 * top topics), in the language they chose (else the default locale).
 *
 * Weeks are UTC and start on Sunday (the Saudi work week). A week's report
 * goes out from REPORT_SEND_HOUR_UTC on Sunday, for REPORT_SEND_WINDOW_MS:
 * a worker that was down for days sends no stale report. Each recipient is
 * claimed (`member.weekly_report_week`, SKIP LOCKED) before the email is
 * sent, so several workers send it once; a failed send releases the claim
 * and a later pass in the window retries it. No model call: the numbers
 * come from the same queries as Analytics.
 */
import { and, asc, eq, inArray, isNull, lt, ne, or } from "@workspace/db";
import { member, organization, user } from "@workspace/db/schema";
import { db } from "@workspace/db/server";
import { isEmailConfigured, sendEmail } from "@workspace/email/server";
import { config as i18nConfig } from "@workspace/i18n";
import { logger } from "@workspace/shared/logger";

import { getWorkspaceReport } from "./report";

import type { WorkspaceReport } from "./report";
import type { EmailVariables } from "@workspace/email";

const DAY_MS = 24 * 60 * 60 * 1000;
/** 08:00 in Riyadh. */
export const REPORT_SEND_HOUR_UTC = 5;
export const REPORT_SEND_WINDOW_MS = 3 * DAY_MS;
export const WEEKLY_REPORT_BATCH_SIZE = 20;
const REPORT_ROLES = ["owner", "admin"];
const REPORT_TOPICS = 5;
const LOCALES = ["ar", "en"] as const;

type ReportLocale = (typeof LOCALES)[number];
type WeeklyReportVariables = EmailVariables["weekly-report"];

export interface WeeklyReportEmail {
  to: string;
  locale: ReportLocale;
  variables: WeeklyReportVariables;
}

export interface WeeklyReportDependencies {
  /** Defaults to the mail provider (`weekly-report` template). */
  send?: (email: WeeklyReportEmail) => Promise<void>;
  /** Defaults to `isEmailConfigured`. */
  isConfigured?: () => boolean;
  /** The app's public URL; defaults to `URL`. */
  appUrl?: string | null;
}

export interface WeeklyReportPassResult {
  claimed: number;
  sent: number;
  failed: number;
}

/**
 * The week reported at `now`: [from, until), where `until` is this week's
 * Sunday 00:00 UTC; `due` while its send window is open.
 */
export function reportWeek(now: Date) {
  const today = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate(),
  );
  const until = new Date(today - now.getUTCDay() * DAY_MS);
  const from = new Date(until.getTime() - 7 * DAY_MS);
  const opensAt = until.getTime() + REPORT_SEND_HOUR_UTC * 60 * 60 * 1000;
  const due =
    now.getTime() >= opensAt &&
    now.getTime() < until.getTime() + REPORT_SEND_WINDOW_MS;
  return {
    from,
    until,
    previousFrom: new Date(from.getTime() - 7 * DAY_MS),
    due,
  };
}

/** Latin digits and Gregorian dates in both languages (docs/BRAND.md §7.2). */
const intlLocale = (locale: ReportLocale) =>
  `${locale === "ar" ? "ar-SA" : "en-GB"}-u-nu-latn-ca-gregory`;

const formatNumber = (value: number, locale: ReportLocale) =>
  new Intl.NumberFormat(intlLocale(locale)).format(value);

/** "29 November - 5 December 2026", last day included, ASCII hyphen. */
export function formatReportPeriod(
  from: Date,
  until: Date,
  locale: ReportLocale,
): string {
  const lastDay = new Date(until.getTime() - DAY_MS);
  return new Intl.DateTimeFormat(intlLocale(locale), {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  })
    .formatRange(from, lastDay)
    .replace(/\s*[\u2013\u2014]\s*/gu, " - ");
}

export function weeklyReportVariables(input: {
  report: WorkspaceReport;
  previousConversations: number;
  workspace: string;
  url: string;
  settingsUrl: string;
  locale: ReportLocale;
}): WeeklyReportVariables {
  const { report, locale } = input;
  const count = (value: number) => formatNumber(value, locale);
  return {
    url: input.url,
    settingsUrl: input.settingsUrl,
    workspace: input.workspace,
    period: formatReportPeriod(report.from, report.until, locale),
    conversations: count(report.conversations),
    previousConversations: count(input.previousConversations),
    resolutionRate:
      report.resolutionRate === null
        ? ""
        : `${formatNumber(Math.round(report.resolutionRate * 100), locale)}%`,
    handedOff: count(report.handedOff),
    unanswered: count(report.unanswered),
    topics: report.topTopics
      .slice(0, REPORT_TOPICS)
      .map((row) => `${row.topic} (${count(row.conversations)})`),
  };
}

const sendTemplate = async (email: WeeklyReportEmail) => {
  await sendEmail({ ...email, template: "weekly-report" });
};

interface ClaimedRecipient {
  memberId: string;
  workspaceId: string;
  previousWeek: Date | null;
  locale: ReportLocale;
  email: string;
}

const asLocale = (value: string | null | undefined): ReportLocale =>
  LOCALES.find((locale) => locale === value) ??
  LOCALES.find((locale) => locale === i18nConfig.defaultLocale) ??
  "ar";

/** Claims recipients still due this week's report. */
async function claimRecipients(
  until: Date,
  options: { workspaceId?: string; batchSize?: number },
): Promise<ClaimedRecipient[]> {
  return db.transaction(async (tx) => {
    const rows = await tx
      .select({
        memberId: member.id,
        workspaceId: member.organizationId,
        previousWeek: member.weeklyReportWeek,
        locale: member.weeklyReportLocale,
        email: user.email,
      })
      .from(member)
      .innerJoin(user, eq(user.id, member.userId))
      .where(
        and(
          options.workspaceId
            ? eq(member.organizationId, options.workspaceId)
            : undefined,
          inArray(member.role, REPORT_ROLES),
          eq(member.weeklyReportEnabled, true),
          or(
            isNull(member.weeklyReportWeek),
            lt(member.weeklyReportWeek, until),
          ),
          // A banned account gets no workspace mail.
          or(isNull(user.banned), ne(user.banned, true)),
        ),
      )
      .orderBy(asc(member.id))
      .limit(options.batchSize ?? WEEKLY_REPORT_BATCH_SIZE)
      .for("update", { of: member, skipLocked: true });
    if (rows.length === 0) return [];
    await tx
      .update(member)
      .set({ weeklyReportWeek: until })
      .where(
        inArray(
          member.id,
          rows.map((row) => row.memberId),
        ),
      );
    return rows.map((row) => ({ ...row, locale: asLocale(row.locale) }));
  });
}

/** A failed send: due again on a later pass, unless re-claimed meanwhile. */
async function releaseClaim(recipient: ClaimedRecipient, until: Date) {
  await db
    .update(member)
    .set({ weeklyReportWeek: recipient.previousWeek })
    .where(
      and(
        eq(member.id, recipient.memberId),
        eq(member.weeklyReportWeek, until),
      ),
    );
}

/** One pass: claims a batch of due recipients and emails each report. */
export async function sendDueWeeklyReports(
  options: { now?: Date; workspaceId?: string; batchSize?: number } = {},
  deps: WeeklyReportDependencies = {},
): Promise<WeeklyReportPassResult> {
  const result: WeeklyReportPassResult = { claimed: 0, sent: 0, failed: 0 };
  if (!(deps.isConfigured ?? isEmailConfigured)()) return result;
  const base =
    deps.appUrl === undefined ? process.env.URL?.trim() || null : deps.appUrl;
  if (!base) return result;
  const week = reportWeek(options.now ?? new Date());
  if (!week.due) return result;

  const recipients = await claimRecipients(week.until, options);
  result.claimed = recipients.length;
  if (recipients.length === 0) return result;

  const workspaceIds = [...new Set(recipients.map((r) => r.workspaceId))];
  const workspaces = new Map(
    (
      await db
        .select({
          id: organization.id,
          name: organization.name,
          slug: organization.slug,
        })
        .from(organization)
        .where(inArray(organization.id, workspaceIds))
    ).map((row) => [row.id, row]),
  );
  // One report per workspace, built when its first recipient is reached
  // (one workspace at a time: a pass never floods the pool).
  const reports = new Map<
    string,
    Promise<{ report: WorkspaceReport; previous: WorkspaceReport }>
  >();
  const reportOf = (workspaceId: string) => {
    let entry = reports.get(workspaceId);
    if (!entry) {
      entry = Promise.all([
        getWorkspaceReport(workspaceId, week.from, week.until),
        getWorkspaceReport(workspaceId, week.previousFrom, week.from),
      ]).then(([report, previous]) => ({ report, previous }));
      reports.set(workspaceId, entry);
    }
    return entry;
  };

  for (const recipient of recipients) {
    const workspace = workspaces.get(recipient.workspaceId);
    if (!workspace) continue;
    const dashboard = `/dashboard/${encodeURIComponent(workspace.slug)}`;
    try {
      const { report, previous } = await reportOf(workspace.id);
      await (deps.send ?? sendTemplate)({
        to: recipient.email,
        locale: recipient.locale,
        variables: weeklyReportVariables({
          report,
          previousConversations: previous.conversations,
          workspace: workspace.name,
          url: new URL(`${dashboard}/analytics?period=7`, base).toString(),
          settingsUrl: new URL(`${dashboard}/settings`, base).toString(),
          locale: recipient.locale,
        }),
      });
      result.sent += 1;
    } catch (error) {
      result.failed += 1;
      logger.warn(
        { errorName: error instanceof Error ? error.name : "Error" },
        "Weekly report email failed",
      );
      await releaseClaim(recipient, week.until).catch(() => undefined);
    }
  }
  return result;
}
