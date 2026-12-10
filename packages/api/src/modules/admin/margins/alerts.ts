/**
 * AI margin alerts (#588), run by the worker: the platform admins (users
 * with the `admin` role) get one email when a workspace's gross margin this
 * UTC month drops below the alert percent (or it costs money and pays
 * nothing), and one when the platform's total AI spend reaches the monthly
 * cap. Each alert is claimed in `ai_margin_alert` (unique per month, kind
 * and workspace) before it is sent, so several workers send it once; if
 * every send fails the claims are released and the next pass retries.
 */
import { and, eq, inArray, isNull, or, sql } from "@workspace/db";
import { aiMarginAlert, user } from "@workspace/db/schema";
import { db } from "@workspace/db/server";
import { isEmailConfigured, sendEmail } from "@workspace/email/server";
import { config as i18nConfig } from "@workspace/i18n";
import { logger } from "@workspace/shared/logger";

import { marginConfigFromEnv, marginPeriod } from "./calc";
import { getMarginReport } from "./queries";

import type { MarginConfig, MarginReport } from "./calc";
import type { EmailVariables } from "@workspace/email";

export const AI_MARGIN_ALERT_KINDS = {
  WORKSPACE_MARGIN: "workspace_margin",
  TOTAL_SPEND: "total_spend",
} as const;

type MarginAlertVariables = EmailVariables["ai-margin-alert"];

export interface MarginAlertEmail {
  to: string;
  locale: string;
  variables: MarginAlertVariables;
}

export interface MarginAlertDependencies {
  /** Defaults to the mail provider (`ai-margin-alert` template). */
  send?: (email: MarginAlertEmail) => Promise<void>;
  /** Defaults to `isEmailConfigured`. */
  isConfigured?: () => boolean;
  /** The app's public URL; defaults to `URL`. */
  appUrl?: string | null;
  /** Defaults to the verified, not banned platform admins' addresses. */
  recipients?: () => Promise<string[]>;
  /** Defaults to the environment (`marginConfigFromEnv`). */
  config?: MarginConfig;
  /** Defaults to `getMarginReport`. */
  report?: (period: string, config: MarginConfig) => Promise<MarginReport>;
}

export interface MarginAlertPassResult {
  /** Alerts newly claimed (and emailed) this pass. */
  alerts: number;
  sent: number;
}

const sendTemplate = (email: MarginAlertEmail) =>
  sendEmail({ ...email, template: "ai-margin-alert" });

/** Emails the platform admins about alerts not yet sent this month. */
export async function runAiMarginAlertPass(
  { now = new Date() }: { now?: Date } = {},
  deps: MarginAlertDependencies = {},
): Promise<MarginAlertPassResult> {
  const result: MarginAlertPassResult = { alerts: 0, sent: 0 };
  if (!(deps.isConfigured ?? isEmailConfigured)()) return result;
  const appUrl =
    deps.appUrl === undefined ? process.env.URL?.trim() || null : deps.appUrl;
  if (!appUrl) {
    logger.warn("[margins] URL is not set; AI margin alerts not sent");
    return result;
  }

  const config = deps.config ?? marginConfigFromEnv();
  const period = marginPeriod(now);
  const report = await (deps.report ?? getMarginReport)(period, config);
  const below = report.rows.filter((row) => row.belowThreshold);
  const candidates = [
    ...below.map((row) => ({
      period,
      kind: AI_MARGIN_ALERT_KINDS.WORKSPACE_MARGIN,
      workspaceId: row.workspaceId,
    })),
    ...(report.overSpendCap
      ? [{ period, kind: AI_MARGIN_ALERT_KINDS.TOTAL_SPEND, workspaceId: null }]
      : []),
  ];
  if (candidates.length === 0) return result;

  const claimed = await db
    .insert(aiMarginAlert)
    .values(candidates)
    .onConflictDoNothing()
    .returning({
      id: aiMarginAlert.id,
      kind: aiMarginAlert.kind,
      workspaceId: aiMarginAlert.workspaceId,
    });
  if (claimed.length === 0) return result;

  const release = () =>
    db.delete(aiMarginAlert).where(
      inArray(
        aiMarginAlert.id,
        claimed.map((row) => row.id),
      ),
    );
  const recipients = await (deps.recipients ?? platformAdminEmails)();
  if (recipients.length === 0) {
    logger.warn("[margins] no platform admin to alert; claims released");
    await release();
    return result;
  }

  const newWorkspaces = new Set(
    claimed.flatMap((row) => (row.workspaceId ? [row.workspaceId] : [])),
  );
  const totalCrossed = claimed.some(
    (row) => row.kind === AI_MARGIN_ALERT_KINDS.TOTAL_SPEND,
  );
  const variables: MarginAlertVariables = {
    url: `${appUrl.replace(/\/$/, "")}/admin/margins?month=${period}`,
    period,
    threshold: `${config.alertMarginPercent}%`,
    workspaces: below
      .filter((row) => newWorkspaces.has(row.workspaceId))
      .map((row) => ({
        name: row.name,
        margin: row.marginPercent === null ? "" : `${row.marginPercent}%`,
        revenue: formatUsd(row.revenueUsd),
        cost: formatUsd(row.aiCostUsd + row.whatsappFeesUsd),
      })),
    totalSpend: totalCrossed ? formatUsd(report.totals.aiCostUsd) : "",
    spendCap:
      totalCrossed && config.monthlySpendCapUsd !== null
        ? formatUsd(config.monthlySpendCapUsd)
        : "",
  };

  const send = deps.send ?? sendTemplate;
  const locale = i18nConfig.defaultLocale;
  const results = await Promise.allSettled(
    recipients.map((to) => send({ to, locale, variables })),
  );
  const failures = results.filter(
    (entry): entry is PromiseRejectedResult => entry.status === "rejected",
  );
  result.sent = results.length - failures.length;
  if (failures.length === results.length) {
    await release();
    throw new Error(
      `[margins] AI margin alert for ${period} not sent; claims released`,
      { cause: failures[0]!.reason },
    );
  }
  if (failures.length > 0) {
    logger.error(
      `[margins] AI margin alert for ${period} failed for ${failures.length} of ${results.length} recipients`,
    );
  }
  result.alerts = claimed.length;
  return result;
}

/** Verified, not banned users with the platform `admin` role. */
export async function platformAdminEmails(): Promise<string[]> {
  const rows = await db
    .select({ email: user.email })
    .from(user)
    .where(
      and(
        sql`'admin' = any(string_to_array(${user.role}, ','))`,
        eq(user.emailVerified, true),
        or(isNull(user.banned), eq(user.banned, false)),
      ),
    );
  return rows.map((row) => row.email);
}

const formatUsd = (value: number) =>
  `$${value.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
