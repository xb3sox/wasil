"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";

import {
  claimDemoBotForUser,
  createPublicDemoBot,
  demoStoreUrlSchema,
} from "@workspace/api/demo";
import { config } from "@workspace/i18n";
import { getTranslation } from "@workspace/i18n/server";
import { logger } from "@workspace/shared/logger";
import { HttpException } from "@workspace/shared/utils";

import { pathsConfig } from "~/config/paths";
import { getSession } from "~/lib/auth/server";

import { demoClaimPath, demoPath } from "./links";

const resolveLocale = (locale: unknown) =>
  typeof locale === "string" && config.locales.includes(locale)
    ? locale
    : config.defaultLocale;

const text = (value: FormDataEntryValue | null) =>
  typeof value === "string" ? value : "";

export interface DemoFormState {
  error: string | null;
}

const ERROR_KEYS = {
  429: "demo.form.tooMany",
  403: "demo.form.blocked",
} as const;

/**
 * The public demo form (issue #580): limited per IP, per store domain and
 * in total, SSRF-checked, then opens the demo page. `locale` comes from the
 * form: the route locale cannot be read inside a Server Action.
 */
export const createDemoAction = async (
  _previous: DemoFormState,
  form: FormData,
): Promise<DemoFormState> => {
  const locale = resolveLocale(form.get("locale"));
  const { t } = await getTranslation({ ns: "marketing", locale });

  const storeUrl = text(form.get("storeUrl"));
  if (!demoStoreUrlSchema.safeParse(storeUrl).success) {
    return { error: t("demo.form.invalid") };
  }

  let token: string;
  try {
    ({ token } = await createPublicDemoBot({
      storeUrl,
      locale,
      headers: await headers(),
    }));
  } catch (error) {
    const status = error instanceof HttpException ? error.status : undefined;
    if (status === 429 || status === 403) {
      return { error: t(ERROR_KEYS[status]) };
    }
    if (status === 400 || status === 404 || status === 422) {
      return { error: t("demo.form.blocked") };
    }
    logger.error(error, "Demo bot creation failed");
    const { t: tCommon } = await getTranslation({ ns: "common", locale });
    return { error: tCommon("error.general") };
  }
  redirect(`/${locale}${demoPath(token)}`);
};

/**
 * "Claim this agent": into the chosen workspace, or a new one. Signed-out
 * visitors go to signup first and come back to the demo page.
 */
export const claimDemoAction = async (form: FormData) => {
  const locale = resolveLocale(form.get("locale"));
  const token = text(form.get("token"));
  const workspaceId = text(form.get("workspaceId")) || null;
  const back = `/${locale}${demoPath(token)}`;

  const session = await getSession();
  if (!session) redirect(`/${locale}${demoClaimPath(token)}`);

  let target: string;
  try {
    const claimed = await claimDemoBotForUser({
      token,
      userId: session.user.id,
      workspaceId,
      headers: await headers(),
    });
    target = pathsConfig.dashboard
      .organization(claimed.workspaceSlug)
      .agents.detail(claimed.agentId);
  } catch (error) {
    const code = error instanceof HttpException ? error.code : undefined;
    if (!(error instanceof HttpException)) {
      logger.error(error, "Demo bot claim failed");
    }
    redirect(
      `${back}?claim=${code === "billing.agent_quota_exceeded" ? "quota" : "failed"}`,
    );
  }
  redirect(`/${locale}${target}`);
};
