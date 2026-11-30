"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  useParams,
  usePathname,
  useRouter,
  useSearchParams,
} from "next/navigation";
import {
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from "react";
import * as z from "zod";

import { useTranslation } from "@workspace/i18n";
import { cn } from "@workspace/ui";
import { Alert, AlertDescription, AlertTitle } from "@workspace/ui-web/alert";
import { Button } from "@workspace/ui-web/button";
import { Card, CardContent } from "@workspace/ui-web/card";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@workspace/ui-web/field";
import { Icons } from "@workspace/ui-web/icons";
import { Input } from "@workspace/ui-web/input";
import { Skeleton } from "@workspace/ui-web/skeleton";
import { Spinner } from "@workspace/ui-web/spinner";

import { pathsConfig } from "~/config/paths";
import { TurboLink } from "~/modules/common/turbo-link";
import { useActiveOrganization } from "~/modules/organization/hooks/use-active-organization";

import { useApiErrorText } from "../hooks/use-api-error-text";
import { useReasonText } from "../hooks/use-reason-text";
import { ApiError, toApiError } from "../lib/api-error";
import {
  CRAWL_READ_AGAIN_AFTER_MS,
  CRAWL_SLOW_AFTER_MS,
  buildFlowSearch,
  cleanSiteTitle,
  canonicalSeedUrl,
  crawlKey,
  crawlReducer,
  crawlStateFor,
  isAgentLanguage,
  nameFromHostname,
  normalizeWebsiteUrl,
  parseFlowParams,
  websiteReadingState,
} from "../lib/create-flow";
import { flowAgentSchema } from "../lib/flow-agent";
import { crawlWebsite } from "../lib/knowledge-api";
import { AgentSettingsSheet } from "./agent-settings-sheet";
import { LanguageField } from "./language-field";
import { PlaygroundView } from "./playground-view";

import type {
  AgentLanguage,
  CrawlState,
  FlowParams,
  FlowStep,
} from "../lib/create-flow";
import type { FlowAgent } from "../lib/flow-agent";
import type { UseQueryResult } from "@tanstack/react-query";

const createdAgentSchema = z.object({ agent: z.object({ id: z.string() }) });

const flowSourcesSchema = z.object({
  sources: z.array(
    z.object({
      type: z.string(),
      status: z.string(),
      createdAt: z.string(),
      metadata: z.record(z.string(), z.unknown()).nullable(),
      lastError: z.string().nullable().optional(),
      latestJob: z
        .object({ status: z.string(), error: z.string().nullable() })
        .nullable()
        .optional(),
      refreshFailed: z.boolean().optional(),
    }),
  ),
});

function useFlowParams() {
  const searchParams = useSearchParams();
  const { locale } = useParams<{ locale?: string }>();
  const uiLanguage: AgentLanguage = isAgentLanguage(locale) ? locale : "ar";
  return useMemo(
    () => parseFlowParams(searchParams, uiLanguage),
    [searchParams, uiLanguage],
  );
}

export function CreateAgentFlow() {
  const { t } = useTranslation("dashboard");
  const router = useRouter();
  const pathname = usePathname();
  const queryClient = useQueryClient();
  const { activeOrganization } = useActiveOrganization();
  const orgId = activeOrganization?.id ?? "";
  const orgSlug = activeOrganization?.slug ?? "";
  const params = useFlowParams();
  const [crawlState, dispatch] = useReducer(crawlReducer, { status: "idle" });
  const currentCrawlKey =
    params.agentId && params.site
      ? crawlKey(params.agentId, params.site)
      : null;
  // Only the reading for the agent and site in the URL counts (history can
  // bring back another agent's preview).
  const crawl = crawlStateFor(crawlState, currentCrawlKey);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const previousStep = useRef<FlowStep>(params.step);
  const errorText = useApiErrorText();
  const reasonText = useReasonText();

  const goTo = useCallback(
    (next: Partial<FlowParams>, mode: "push" | "replace" = "push") => {
      const url = `${pathname}${buildFlowSearch({ ...params, ...next })}`;
      if (mode === "replace") router.replace(url, { scroll: false });
      else router.push(url, { scroll: false });
    },
    [params, pathname, router],
  );

  // Move focus to the new step's heading so keyboard and screen-reader users
  // land on what changed (not on first render: the page heading comes first).
  useEffect(() => {
    if (previousStep.current !== params.step) {
      previousStep.current = params.step;
      headingRef.current?.focus();
    }
  }, [params.step]);

  const agentQuery = useQuery({
    queryKey: ["agent", orgId, params.agentId, "create-flow"],
    enabled: !!orgId && !!params.agentId,
    queryFn: async () => {
      const res = await fetch(
        `/api/organizations/${orgId}/agents/${params.agentId}`,
        { credentials: "include" },
      );
      if (!res.ok) throw await toApiError(res);
      return flowAgentSchema.parse(await res.json());
    },
    retry: (count, error) =>
      !(error instanceof ApiError && error.status < 500) && count < 2,
  });

  const invalidateAgent = useCallback(
    async (agentId: string) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["agent", orgId, agentId] }),
        queryClient.invalidateQueries({
          queryKey: ["sources", orgId, agentId],
        }),
        queryClient.invalidateQueries({ queryKey: ["agents", orgId] }),
      ]);
    },
    [orgId, queryClient],
  );

  // The worker reads the site; this page only waits. Leaving the page stops
  // the waiting (a refresh rebuilds the state from the stored source).
  const waiting = useRef<AbortController | null>(null);
  useEffect(() => () => waiting.current?.abort(), []);

  const readWebsite = useCallback(
    async (agentId: string, url: string) => {
      const key = crawlKey(agentId, url);
      dispatch({ type: "queue", key });
      dispatch({ type: "start", key });
      waiting.current?.abort();
      const run = new AbortController();
      waiting.current = run;
      try {
        // The API queues the reading; this waits until the worker is done.
        const result = await crawlWebsite(orgId, agentId, url, run.signal);
        if (result.superseded) {
          // A newer reading of this site took over: no counts or title of its
          // own. Back to idle, so the status is rebuilt from the stored source
          // (as after a refresh), and the agent is not renamed from it.
          dispatch({ type: "reset" });
          await invalidateAgent(agentId);
          return;
        }
        dispatch({
          type: "succeed",
          key,
          pagesCount: result.pagesCount,
          skippedCount: result.skippedCount,
        });

        // Prefer the site's own <title> over the hostname. The API applies
        // the rename only while the saved name is still the hostname, so a
        // rename made meanwhile is never overwritten.
        const title = cleanSiteTitle(result.siteTitle);
        if (title) {
          await fetch(`/api/organizations/${orgId}/agents/${agentId}`, {
            method: "PATCH",
            credentials: "include",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              name: title,
              ifNameEquals: nameFromHostname(new URL(url).hostname),
            }),
          }).catch(() => undefined);
        }
      } catch (error) {
        if (run.signal.aborted) return;
        // A 422 without a code is the worker's reason for a failed reading;
        // coded failures (blocked address, quota) are mapped.
        const reason =
          error instanceof ApiError && error.status === 422 && !error.code
            ? reasonText(error.message)
            : errorText(error);
        dispatch({ type: "fail", key, reason });
      }
      await invalidateAgent(agentId);
    },
    [errorText, invalidateAgent, orgId, reasonText],
  );

  const slowTimerKey =
    crawl.status === "reading" && !crawl.slow ? crawl.key : null;
  useEffect(() => {
    if (!slowTimerKey) return;
    const timer = window.setTimeout(
      () => dispatch({ type: "slow", key: slowTimerKey }),
      CRAWL_SLOW_AFTER_MS,
    );
    return () => window.clearTimeout(timer);
  }, [slowTimerKey]);

  // After a refresh the in-flight request is gone: rebuild the status from
  // the agent's website source for this site, and keep checking until it
  // reaches a final state.
  const needsRestore =
    !!params.site &&
    !!params.agentId &&
    (crawl.status === "idle" ||
      crawl.status === "unknown" ||
      (crawl.status === "reading" && crawl.restored === true));
  const sourcesQuery = useQuery({
    queryKey: ["sources", orgId, params.agentId, "create-flow"],
    enabled: needsRestore && !!orgId,
    refetchInterval:
      crawl.status === "unknown" || crawl.status === "reading" ? 5_000 : false,
    queryFn: async () => {
      const res = await fetch(
        `/api/organizations/${orgId}/agents/${params.agentId}/sources`,
        { credentials: "include" },
      );
      if (!res.ok) throw await toApiError(res);
      return flowSourcesSchema.parse(await res.json());
    },
  });
  useEffect(() => {
    if (!needsRestore || !params.site || !currentCrawlKey) return;
    if (!sourcesQuery.data) return;
    const seed = canonicalSeedUrl(params.site);
    const website = sourcesQuery.data.sources.find(
      (s) => s.type === "url" && s.metadata?.seedUrl === seed,
    );
    const pagesCount = website?.metadata?.pagesCount;
    const reading = website ? websiteReadingState(website) : null;
    dispatch({
      type: "restore",
      key: currentCrawlKey,
      source: reading
        ? {
            status: reading.status,
            pagesCount: typeof pagesCount === "number" ? pagesCount : null,
            errorMessage: reading.error ? reasonText(reading.error) : null,
          }
        : null,
    });
  }, [
    currentCrawlKey,
    needsRestore,
    params.site,
    reasonText,
    sourcesQuery.data,
  ]);

  if (!orgId) {
    return <FlowSkeleton />;
  }

  const routes = pathsConfig.dashboard.organization(orgSlug).agents;
  const agent = agentQuery.data;
  const steps: { id: FlowStep; label: string }[] = [
    { id: "start", label: t("agents.create.steps.start") },
    { id: "preview", label: t("agents.create.steps.preview") },
    { id: "live", label: t("agents.create.steps.live") },
  ];

  const agentMissing =
    !!params.agentId &&
    agentQuery.isError &&
    agentQuery.error instanceof ApiError &&
    agentQuery.error.status === 404;

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold">{t("agents.create.title")}</h1>
        <p className="text-muted-foreground text-sm">
          {t("agents.create.subtitle")}
        </p>
      </header>

      <nav aria-label={t("agents.create.steps.label")}>
        <ol className="grid grid-cols-3 gap-2">
          {steps.map((step, index) => {
            const current = step.id === params.step;
            const reachable =
              !current && (step.id === "start" || !!params.agentId);
            const content = (
              <>
                <span
                  aria-hidden="true"
                  className={cn(
                    "flex size-6 shrink-0 items-center justify-center rounded-full border text-xs font-medium tabular-nums",
                    current &&
                      "border-primary bg-primary text-primary-foreground",
                  )}
                >
                  {index + 1}
                </span>
                <span className="truncate">{step.label}</span>
              </>
            );
            return (
              <li
                key={step.id}
                aria-current={current ? "step" : undefined}
                className={cn(
                  "flex min-w-0 items-center gap-2 border-t-2 pt-2 text-sm",
                  current
                    ? "border-primary font-medium"
                    : "text-muted-foreground border-border",
                )}
              >
                {reachable ? (
                  <button
                    type="button"
                    className="hover:text-foreground focus-visible:ring-ring flex min-w-0 items-center gap-2 rounded-sm outline-none focus-visible:ring-2"
                    onClick={() => goTo({ step: step.id })}
                  >
                    <span className="sr-only">
                      {t("agents.create.steps.goTo", { index: index + 1 })}
                    </span>
                    {content}
                  </button>
                ) : (
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="sr-only">
                      {t("agents.create.steps.number", { index: index + 1 })}
                    </span>
                    {content}
                  </span>
                )}
              </li>
            );
          })}
        </ol>
      </nav>

      {agentMissing ? (
        <Alert variant="destructive">
          <Icons.TriangleAlert />
          <AlertTitle>{t("agents.create.missing.title")}</AlertTitle>
          <AlertDescription className="flex flex-col items-start gap-3">
            <p>{t("agents.create.missing.body")}</p>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                dispatch({ type: "reset" });
                router.push(pathname);
              }}
            >
              {t("agents.create.missing.restart")}
            </Button>
          </AlertDescription>
        </Alert>
      ) : params.step === "start" ? (
        <StartStep
          headingRef={headingRef}
          orgId={orgId}
          params={params}
          agent={agent}
          onCreated={(agentId, language, site) => {
            goTo({ step: "preview", agentId, language, site });
            if (site) void readWebsite(agentId, site);
          }}
          onContinue={() => goTo({ step: "preview" })}
          onRestart={() => {
            dispatch({ type: "reset" });
            router.push(pathname);
          }}
        />
      ) : params.step === "preview" ? (
        <PreviewStep
          headingRef={headingRef}
          orgId={orgId}
          params={params}
          agentQuery={agentQuery}
          crawl={crawl}
          knowledgeHref={routes.knowledge(params.agentId ?? "")}
          onRetryCrawl={() => {
            if (params.agentId && params.site) {
              void readWebsite(params.agentId, params.site);
            }
          }}
          onCheckAgain={() => void sourcesQuery.refetch()}
          checkFailed={needsRestore && sourcesQuery.isError}
          onLanguageSaved={(language) => goTo({ language }, "replace")}
          onBack={() => goTo({ step: "start" })}
          onNext={() => goTo({ step: "live" })}
        />
      ) : (
        <LiveStep
          headingRef={headingRef}
          orgId={orgId}
          agentQuery={agentQuery}
          deployHref={routes.deploy(params.agentId ?? "")}
          overviewHref={routes.detail(params.agentId ?? "")}
          onPublished={() => invalidateAgent(params.agentId ?? "")}
          onBack={() => goTo({ step: "preview" })}
        />
      )}
    </div>
  );
}

function FlowSkeleton() {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <Skeleton className="h-14 w-2/3" />
      <Skeleton className="h-8 w-full" />
      <Skeleton className="h-64 w-full" />
    </div>
  );
}

interface StepHeadingProps {
  headingRef: React.RefObject<HTMLHeadingElement | null>;
  title: string;
  description: string;
}

function StepHeading({ headingRef, title, description }: StepHeadingProps) {
  return (
    <div className="flex flex-col gap-1">
      <h2
        id="create-step-heading"
        ref={headingRef}
        tabIndex={-1}
        className="text-lg font-semibold outline-none"
      >
        {title}
      </h2>
      <p className="text-muted-foreground text-sm">{description}</p>
    </div>
  );
}

type AgentQuery = UseQueryResult<FlowAgent>;

/* -------------------------------------------------------------------------- */
/* Step 1: start                                                              */
/* -------------------------------------------------------------------------- */

function StartStep({
  headingRef,
  orgId,
  params,
  agent,
  onCreated,
  onContinue,
  onRestart,
}: {
  headingRef: StepHeadingProps["headingRef"];
  orgId: string;
  params: FlowParams;
  agent: FlowAgent | undefined;
  onCreated: (
    agentId: string,
    language: AgentLanguage,
    site: string | null,
  ) => void;
  onContinue: () => void;
  onRestart: () => void;
}) {
  const { t } = useTranslation("dashboard");
  const errorText = useApiErrorText();
  const [mode, setMode] = useState<"website" | "blank">("website");
  const [website, setWebsite] = useState("");
  const [name, setName] = useState("");
  const [language, setLanguage] = useState<AgentLanguage>(params.language);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  if (params.agentId) {
    return (
      <section
        aria-labelledby="create-step-heading"
        className="flex flex-col gap-4"
      >
        <StepHeading
          headingRef={headingRef}
          title={t("agents.create.start.createdTitle")}
          description={t("agents.create.start.createdBody", {
            name: agent?.agent.name ?? t("agents.defaultName"),
          })}
        />
        <div className="flex flex-wrap gap-2">
          <Button onClick={onContinue}>
            {t("agents.create.start.continue")}
            <Icons.ArrowRight className="rtl:-scale-x-100" />
          </Button>
          <Button variant="outline" onClick={onRestart}>
            {t("agents.create.start.another")}
          </Button>
        </div>
      </section>
    );
  }

  const submit = async () => {
    setSubmitError(null);
    let site: string | null = null;
    let agentName: string;
    if (mode === "website") {
      const check = normalizeWebsiteUrl(website);
      if (!check.ok) {
        setFieldError(t(`agents.create.start.urlError.${check.reason}`));
        return;
      }
      site = check.url;
      agentName = nameFromHostname(check.hostname);
      setWebsite(check.url);
    } else {
      agentName = name.trim();
      if (!agentName) {
        setFieldError(t("agents.create.start.nameError"));
        return;
      }
    }
    setFieldError(null);
    setPending(true);
    try {
      const res = await fetch(`/api/organizations/${orgId}/agents`, {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: agentName, language }),
      });
      if (!res.ok) throw await toApiError(res);
      const created = createdAgentSchema.parse(await res.json());
      onCreated(created.agent.id, language, site);
    } catch (error) {
      setSubmitError(errorText(error));
    } finally {
      setPending(false);
    }
  };

  const fieldId = mode === "website" ? "agent-website" : "agent-name";
  const describedBy = [
    `${fieldId}-hint`,
    fieldError ? `${fieldId}-error` : null,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <section
      aria-labelledby="create-step-heading"
      className="flex flex-col gap-4"
    >
      <StepHeading
        headingRef={headingRef}
        title={t("agents.create.start.title")}
        description={
          mode === "website"
            ? t("agents.create.start.description")
            : t("agents.create.start.blankDescription")
        }
      />
      <Card>
        <CardContent className="pt-6">
          <form
            noValidate
            className="flex flex-col gap-5"
            onSubmit={(event) => {
              event.preventDefault();
              if (!pending) void submit();
            }}
          >
            {mode === "website" ? (
              <Field data-invalid={!!fieldError}>
                <FieldLabel htmlFor="agent-website">
                  {t("agents.create.start.urlLabel")}
                </FieldLabel>
                <Input
                  id="agent-website"
                  name="website"
                  type="text"
                  inputMode="url"
                  autoComplete="url"
                  autoCapitalize="none"
                  spellCheck={false}
                  dir="ltr"
                  placeholder={t("agents.create.start.urlPlaceholder")}
                  value={website}
                  aria-invalid={!!fieldError}
                  aria-describedby={describedBy}
                  onChange={(event) => {
                    setWebsite(event.target.value);
                    if (fieldError) setFieldError(null);
                  }}
                />
                <FieldDescription id="agent-website-hint">
                  {t("agents.create.start.urlHint")}
                </FieldDescription>
                {fieldError && (
                  <FieldError id="agent-website-error">{fieldError}</FieldError>
                )}
              </Field>
            ) : (
              <Field data-invalid={!!fieldError}>
                <FieldLabel htmlFor="agent-name">
                  {t("agents.nameLabel")}
                </FieldLabel>
                <Input
                  id="agent-name"
                  name="name"
                  dir="auto"
                  maxLength={100}
                  placeholder={t("agents.create.start.namePlaceholder")}
                  value={name}
                  aria-invalid={!!fieldError}
                  aria-describedby={describedBy}
                  onChange={(event) => {
                    setName(event.target.value);
                    if (fieldError) setFieldError(null);
                  }}
                />
                <FieldDescription id="agent-name-hint">
                  {t("agents.create.start.nameHint")}
                </FieldDescription>
                {fieldError && (
                  <FieldError id="agent-name-error">{fieldError}</FieldError>
                )}
              </Field>
            )}

            <LanguageField
              idPrefix="create"
              value={language}
              onChange={setLanguage}
            />

            {submitError && (
              <Alert variant="destructive">
                <Icons.TriangleAlert />
                <AlertDescription>{submitError}</AlertDescription>
              </Alert>
            )}

            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <Button type="submit" disabled={pending}>
                {pending && <Spinner aria-hidden />}
                {pending
                  ? t("agents.create.start.creating")
                  : mode === "website"
                    ? t("agents.create.start.submitWebsite")
                    : t("agents.create.start.submitBlank")}
              </Button>
              <Button
                type="button"
                variant="link"
                className="px-0"
                disabled={pending}
                onClick={() => {
                  setMode(mode === "website" ? "blank" : "website");
                  setFieldError(null);
                  setSubmitError(null);
                }}
              >
                {mode === "website"
                  ? t("agents.create.start.switchToBlank")
                  : t("agents.create.start.switchToWebsite")}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/* Step 2: preview                                                            */
/* -------------------------------------------------------------------------- */

function PreviewStep({
  headingRef,
  orgId,
  params,
  agentQuery,
  crawl,
  knowledgeHref,
  onRetryCrawl,
  onCheckAgain,
  checkFailed,
  onLanguageSaved,
  onBack,
  onNext,
}: {
  headingRef: StepHeadingProps["headingRef"];
  orgId: string;
  params: FlowParams;
  agentQuery: AgentQuery;
  crawl: CrawlState;
  knowledgeHref: string;
  onRetryCrawl: () => void;
  onCheckAgain: () => void;
  checkFailed: boolean;
  onLanguageSaved: (language: AgentLanguage) => void;
  onBack: () => void;
  onNext: () => void;
}) {
  const { t } = useTranslation("dashboard");
  const errorText = useApiErrorText();
  const agent = agentQuery.data;

  return (
    <section
      aria-labelledby="create-step-heading"
      className="flex flex-col gap-4"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <StepHeading
          headingRef={headingRef}
          title={t("agents.create.preview.title")}
          description={t("agents.create.preview.description")}
        />
        {agent && (
          <AgentSettingsSheet
            key={`${orgId}:${agent.agent.id}`}
            orgId={orgId}
            agent={agent}
            language={agent.language ?? params.language}
            onLanguageSaved={onLanguageSaved}
          />
        )}
      </div>

      <WebsiteStatus
        site={params.site}
        crawl={crawl}
        knowledgeHref={knowledgeHref}
        onRetry={onRetryCrawl}
        onCheckAgain={onCheckAgain}
        checkFailed={checkFailed}
      />

      {agentQuery.isLoading ? (
        <Skeleton className="h-96 w-full" />
      ) : agentQuery.isError || !agent ? (
        <Alert variant="destructive">
          <Icons.TriangleAlert />
          <AlertTitle>{t("agents.create.preview.loadError")}</AlertTitle>
          <AlertDescription className="flex flex-col items-start gap-3">
            <p>{errorText(agentQuery.error)}</p>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void agentQuery.refetch()}
            >
              {t("agents.retry")}
            </Button>
          </AlertDescription>
        </Alert>
      ) : (
        <>
          {agent.modelMode === "unconfigured" ? (
            <Alert variant="destructive">
              <Icons.Info />
              <AlertTitle>
                {t("agents.create.preview.notConfiguredTitle")}
              </AlertTitle>
              <AlertDescription>
                {t("agents.create.preview.notConfiguredBody")}
              </AlertDescription>
            </Alert>
          ) : (
            agent.modelConfigured === false && (
              <Alert>
                <Icons.Info />
                <AlertTitle>
                  {t("agents.create.preview.offlineTitle")}
                </AlertTitle>
                <AlertDescription>
                  {t("agents.create.preview.offlineBody")}
                </AlertDescription>
              </Alert>
            )
          )}
          <PlaygroundView
            key={`${orgId}:${agent.agent.id}`}
            agentId={agent.agent.id}
            suggestions={agent.agent.suggestedPrompts ?? []}
            className="h-[34rem] max-h-[75svh]"
          />
        </>
      )}

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-between">
        <Button variant="outline" onClick={onBack}>
          <Icons.ArrowLeft className="rtl:-scale-x-100" />
          {t("agents.create.back")}
        </Button>
        <Button onClick={onNext} disabled={!agent}>
          {t("agents.create.preview.next")}
          <Icons.ArrowRight className="rtl:-scale-x-100" />
        </Button>
      </div>
    </section>
  );
}

function WebsiteStatus({
  site,
  crawl,
  knowledgeHref,
  onRetry,
  onCheckAgain,
  checkFailed,
}: {
  site: string | null;
  crawl: CrawlState;
  knowledgeHref: string;
  onRetry: () => void;
  onCheckAgain: () => void;
  /** The source list could not be loaded while rebuilding the status. */
  checkFailed: boolean;
}) {
  const { t } = useTranslation("dashboard");
  // Bidi-isolate the Latin hostname so Arabic sentences around it (and the
  // page count after it) keep their order.
  const host = site ? `\u2068${new URL(site).hostname}\u2069` : "";

  // After a refresh the original request may still be running on the
  // server (the source only appears once it finishes), so a second read is
  // offered only after it has had time to finish, to avoid duplicates.
  const unknownKey = crawl.status === "unknown" ? crawl.key : null;
  const [readAgainKey, setReadAgainKey] = useState<string | null>(null);
  useEffect(() => {
    if (!unknownKey) return;
    const timer = window.setTimeout(
      () => setReadAgainKey(unknownKey),
      CRAWL_READ_AGAIN_AFTER_MS,
    );
    return () => window.clearTimeout(timer);
  }, [unknownKey]);
  const canReadAgain = unknownKey !== null && readAgainKey === unknownKey;

  let icon: React.ReactNode;
  let title: string;
  let body: string | null = null;
  let actions: React.ReactNode = null;

  if (!site) {
    icon = <Icons.BookOpen className="text-muted-foreground size-4" />;
    title = t("agents.create.website.noneTitle");
    body = t("agents.create.website.noneBody");
  } else if (crawl.status === "done") {
    icon = <Icons.CircleCheck className="text-success size-4" />;
    title = t("agents.create.website.doneTitle", {
      pages: crawl.pagesCount,
      host,
    });
    body = t("agents.create.website.doneBody");
  } else if (crawl.status === "failed") {
    icon = <Icons.TriangleAlert className="text-destructive size-4" />;
    title = t("agents.create.website.failedTitle", { host });
    body = crawl.reason || t("agents.create.errors.server");
    actions = (
      <Button size="sm" variant="outline" onClick={onRetry}>
        {t("agents.create.website.retry")}
      </Button>
    );
  } else if (crawl.status === "idle" && checkFailed) {
    icon = <Icons.TriangleAlert className="text-destructive size-4" />;
    title = t("agents.create.website.checkFailedTitle", { host });
    body = t("agents.create.errors.network");
    actions = (
      <Button size="sm" variant="outline" onClick={onCheckAgain}>
        {t("agents.create.website.checkAgain")}
      </Button>
    );
  } else if (crawl.status === "unknown") {
    icon = <Icons.Info className="text-muted-foreground size-4" />;
    title = t("agents.create.website.unknownTitle", { host });
    body = t("agents.create.website.unknownBody");
    actions = (
      <>
        <Button size="sm" variant="outline" onClick={onCheckAgain}>
          {t("agents.create.website.checkAgain")}
        </Button>
        {canReadAgain && (
          <Button size="sm" variant="ghost" onClick={onRetry}>
            {t("agents.create.website.readAgain")}
          </Button>
        )}
      </>
    );
  } else {
    // idle (status being restored after a refresh), queued or reading
    icon = <Spinner aria-hidden className="text-primary size-4" />;
    title =
      crawl.status === "reading"
        ? t("agents.create.website.readingTitle", { host })
        : crawl.status === "queued"
          ? t("agents.create.website.queuedTitle", { host })
          : t("agents.create.website.checkingTitle", { host });
    body =
      crawl.status === "reading" && crawl.slow
        ? t("agents.create.website.slowBody")
        : t("agents.create.website.readingBody");
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="bg-card flex min-h-24 flex-col gap-2 rounded-lg border px-4 py-3 text-sm sm:flex-row sm:items-start sm:justify-between"
    >
      <div className="flex min-w-0 items-start gap-3">
        <span className="mt-0.5 shrink-0">{icon}</span>
        <div className="flex min-w-0 flex-col gap-1">
          <p className="font-medium break-words">{title}</p>
          {body && <p className="text-muted-foreground">{body}</p>}
          <TurboLink
            href={knowledgeHref}
            className="text-primary w-fit underline-offset-4 hover:underline"
          >
            {t("agents.create.website.manageSources")}
          </TurboLink>
        </div>
      </div>
      {actions && (
        <div className="flex shrink-0 flex-wrap gap-2">{actions}</div>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Step 3: go live                                                            */
/* -------------------------------------------------------------------------- */

function LiveStep({
  headingRef,
  orgId,
  agentQuery,
  deployHref,
  overviewHref,
  onPublished,
  onBack,
}: {
  headingRef: StepHeadingProps["headingRef"];
  orgId: string;
  agentQuery: AgentQuery;
  deployHref: string;
  overviewHref: string;
  onPublished: () => Promise<void>;
  onBack: () => void;
}) {
  const { t } = useTranslation("dashboard");
  const errorText = useApiErrorText();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const agent = agentQuery.data;
  const published = !!agent?.agent.currentReleaseId;

  const publish = async () => {
    if (!agent) return;
    setPending(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/organizations/${orgId}/agents/${agent.agent.id}/releases`,
        {
          method: "POST",
          credentials: "include",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({}),
        },
      );
      if (!res.ok) throw await toApiError(res);
      await onPublished();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setPending(false);
    }
  };

  return (
    <section
      aria-labelledby="create-step-heading"
      className="flex flex-col gap-4"
    >
      <StepHeading
        headingRef={headingRef}
        title={t("agents.create.live.title")}
        description={t("agents.create.live.description")}
      />

      {agentQuery.isLoading ? (
        <Skeleton className="h-40 w-full" />
      ) : !agent ? (
        <Alert variant="destructive">
          <Icons.TriangleAlert />
          <AlertTitle>{t("agents.create.preview.loadError")}</AlertTitle>
          <AlertDescription className="flex flex-col items-start gap-3">
            <p>{errorText(agentQuery.error)}</p>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void agentQuery.refetch()}
            >
              {t("agents.retry")}
            </Button>
          </AlertDescription>
        </Alert>
      ) : (
        <Card>
          <CardContent className="flex flex-col gap-4 pt-6">
            <div role="status" aria-live="polite" className="min-h-6">
              {published ? (
                <p className="text-success flex items-center gap-2 text-sm font-medium">
                  <Icons.CircleCheck className="size-4" />
                  {t("agents.create.live.published", {
                    name: agent.agent.name,
                  })}
                </p>
              ) : (
                <p className="text-muted-foreground text-sm">
                  {t("agents.create.live.draft", { name: agent.agent.name })}
                </p>
              )}
            </div>

            {error && (
              <Alert variant="destructive">
                <Icons.TriangleAlert />
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}

            <div className="flex flex-wrap gap-2">
              {published ? (
                <Button
                  nativeButton={false}
                  render={<TurboLink href={deployHref} />}
                >
                  {t("agents.create.live.openDeploy")}
                  <Icons.ArrowRight className="rtl:-scale-x-100" />
                </Button>
              ) : null}
              <Button
                variant={published ? "outline" : "default"}
                disabled={pending}
                onClick={() => void publish()}
              >
                {pending && <Spinner aria-hidden />}
                {pending
                  ? t("agents.publishing")
                  : published
                    ? t("agents.create.live.publishAgain")
                    : t("agents.create.live.publish")}
              </Button>
            </div>
            {published && (
              <p className="text-muted-foreground text-sm">
                {t("agents.create.live.deployHint")}
              </p>
            )}
          </CardContent>
        </Card>
      )}

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-between">
        <Button variant="outline" onClick={onBack}>
          <Icons.ArrowLeft className="rtl:-scale-x-100" />
          {t("agents.create.back")}
        </Button>
        <Button
          variant="ghost"
          nativeButton={false}
          render={<TurboLink href={overviewHref} />}
        >
          {t("agents.create.live.openOverview")}
        </Button>
      </div>
    </section>
  );
}
