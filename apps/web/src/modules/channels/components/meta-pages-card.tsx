"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter, useSearchParams } from "next/navigation";
import { useId, useState } from "react";

import { useTranslation } from "@workspace/i18n";
import { Alert, AlertDescription, AlertTitle } from "@workspace/ui-web/alert";
import { Badge } from "@workspace/ui-web/badge";
import { Button } from "@workspace/ui-web/button";
import { Icons } from "@workspace/ui-web/icons";
import { Input } from "@workspace/ui-web/input";
import { Label } from "@workspace/ui-web/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@workspace/ui-web/select";
import { Skeleton } from "@workspace/ui-web/skeleton";
import { Spinner } from "@workspace/ui-web/spinner";
import { toast } from "@workspace/ui-web/toast";

import {
  SettingsCard,
  SettingsCardContent,
  SettingsCardDescription,
  SettingsCardHeader,
  SettingsCardTitle,
} from "~/modules/common/layout/dashboard/settings-card";
import { LoadErrorRow } from "~/modules/common/states/load-error-row";

import { channels } from "../lib/api";
import {
  metaConnectOutcomeOf,
  metaPageLinks,
  withoutMetaOutcome,
} from "../lib/meta-pages";
import { useChannelsErrorText } from "../lib/use-channels-error";
import { ConfirmAction } from "./confirm-action";

import type { MetaPage } from "../lib/api";

interface AgentOption {
  id: string;
  name: string;
}

type Platform = "messenger" | "instagram";

/**
 * Messenger and Instagram (issue #107): an admin picks the answering agent
 * and signs in with Facebook; every Page granted there (and its Instagram
 * professional account) is connected. The Page access never reaches the
 * browser. Until the deployment's Meta app is set up (and approved by Meta),
 * the card says so; where the simulator is on, a test Page can be added and
 * messaged without Meta.
 */
export function MetaPagesCard({
  organizationId,
  roleKnown,
  canManage,
  agents,
  agentsReady,
  nameOf,
  navigate = (url) => window.location.assign(url),
}: {
  organizationId: string;
  roleKnown: boolean;
  canManage: boolean;
  agents: readonly AgentOption[];
  agentsReady: boolean;
  nameOf: (agentId: string) => string | undefined;
  /** Opens Meta's sign-in page (replaced in tests). */
  navigate?: (url: string) => void;
}) {
  const { t } = useTranslation("dashboard");
  const query = useQuery({
    ...channels.queries.metaPages(organizationId),
    enabled: canManage,
  });
  const pages = query.data?.pages ?? [];

  return (
    <SettingsCard>
      <SettingsCardHeader>
        <SettingsCardTitle>{t("channels.metaPages.title")}</SettingsCardTitle>
        <SettingsCardDescription>
          {t("channels.metaPages.description")}
        </SettingsCardDescription>
      </SettingsCardHeader>
      <SettingsCardContent className="flex flex-col gap-4">
        {!roleKnown ? (
          <Skeleton className="h-20 w-full" />
        ) : !canManage ? (
          <p className="text-muted-foreground text-sm">
            {t("channels.metaPages.restrictedBody")}
          </p>
        ) : (
          <>
            <ConnectOutcome />
            {query.data && !query.data.oauthConfigured ? (
              <Alert>
                <Icons.TriangleAlert aria-hidden="true" />
                <AlertTitle>
                  {t("channels.metaPages.unconfiguredTitle")}
                </AlertTitle>
                <AlertDescription>
                  {t("channels.metaPages.unconfiguredBody")}
                </AlertDescription>
              </Alert>
            ) : null}
            <ConnectForm
              organizationId={organizationId}
              agents={agents}
              agentsReady={agentsReady}
              oauthConfigured={query.data?.oauthConfigured === true}
              simulatorEnabled={query.data?.simulatorEnabled === true}
              navigate={navigate}
            />

            {query.isPending ? (
              <Skeleton className="h-16 w-full" aria-hidden="true" />
            ) : query.isError ? (
              <LoadErrorRow
                title={t("channels.metaPages.loadError")}
                retryLabel={t("channels.retry")}
                onRetry={() => void query.refetch()}
              />
            ) : pages.length === 0 ? (
              <p className="text-muted-foreground text-sm">
                {t("channels.metaPages.empty")}
              </p>
            ) : (
              <>
                <ul
                  aria-label={t("channels.metaPages.listLabel")}
                  className="flex flex-col gap-2"
                >
                  {pages.map((page) => (
                    <PageRow
                      key={page.id}
                      organizationId={organizationId}
                      page={page}
                      agentName={nameOf(page.agentId)}
                    />
                  ))}
                </ul>
                <p className="text-muted-foreground text-xs">
                  {t("channels.metaPages.routingHint")}
                </p>
              </>
            )}
          </>
        )}
      </SettingsCardContent>
    </SettingsCard>
  );
}

/** How the Facebook sign-in went, as the API's callback reported it. */
function ConnectOutcome() {
  const { t } = useTranslation("dashboard");
  const router = useRouter();
  const searchParams = useSearchParams();
  const outcome = metaConnectOutcomeOf(searchParams);
  if (!outcome) return null;

  const dismiss = () => {
    const query = withoutMetaOutcome(searchParams.toString());
    router.replace(query ? `?${query}` : window.location.pathname, {
      scroll: false,
    });
  };
  const ok = outcome.status === "connected";

  return (
    <Alert variant={ok ? "default" : "destructive"}>
      {ok ? (
        <Icons.BadgeCheck aria-hidden="true" />
      ) : (
        <Icons.TriangleAlert aria-hidden="true" />
      )}
      <AlertTitle>
        {t(`channels.metaPages.outcome.${outcome.status}`, {
          count: outcome.connected,
        })}
      </AlertTitle>
      {outcome.taken > 0 || outcome.failed > 0 ? (
        <AlertDescription>
          {outcome.taken > 0 ? (
            <p>
              {t("channels.metaPages.outcome.taken", { count: outcome.taken })}
            </p>
          ) : null}
          {outcome.failed > 0 ? (
            <p>
              {t("channels.metaPages.outcome.failedPages", {
                count: outcome.failed,
              })}
            </p>
          ) : null}
        </AlertDescription>
      ) : null}
      <div className="col-start-2 mt-2">
        <Button type="button" size="xs" variant="outline" onClick={dismiss}>
          {t("channels.metaPages.outcome.dismiss")}
        </Button>
      </div>
    </Alert>
  );
}

function ConnectForm({
  organizationId,
  agents,
  agentsReady,
  oauthConfigured,
  simulatorEnabled,
  navigate,
}: {
  organizationId: string;
  agents: readonly AgentOption[];
  agentsReady: boolean;
  oauthConfigured: boolean;
  simulatorEnabled: boolean;
  navigate: (url: string) => void;
}) {
  const { t } = useTranslation("dashboard");
  const queryClient = useQueryClient();
  const errorText = useChannelsErrorText();
  const [agentId, setAgentId] = useState("");
  const [agentMissing, setAgentMissing] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const start = useMutation(channels.mutations.startMetaOAuth);
  const addTestPage = useMutation({
    ...channels.mutations.createMetaTestPage,
    onSettled: () => {
      void queryClient.invalidateQueries({
        queryKey: channels.queries.metaPages(organizationId).queryKey,
      });
    },
  });

  const chosenAgent = (): string | null => {
    if (agentId) return agentId;
    setAgentMissing(true);
    document.getElementById("meta-page-agentId")?.focus();
    return null;
  };

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    setFormError(null);
    const agent = chosenAgent();
    if (!agent) return;
    start.mutate(
      { organizationId, agentId: agent },
      {
        // Meta's dialog comes back to the API, which returns to this page.
        onSuccess: (data) => navigate(data.url),
        onError: (error) => setFormError(errorText(error)),
      },
    );
  };

  const createTestPage = () => {
    setFormError(null);
    const agent = chosenAgent();
    if (!agent) return;
    addTestPage.mutate(
      { organizationId, agentId: agent },
      {
        onSuccess: () =>
          toast.add({
            title: t("channels.metaPages.testPageAdded"),
            type: "success",
          }),
        onError: (error) => setFormError(errorText(error)),
      },
    );
  };

  const agentItems = agents.map((agent) => ({
    value: agent.id,
    label: agent.name,
  }));

  return (
    <form
      onSubmit={submit}
      noValidate
      aria-labelledby="meta-page-form-title"
      className="flex flex-col gap-4 rounded-lg border p-4"
    >
      <div className="flex flex-col gap-1">
        <h3 id="meta-page-form-title" className="font-semibold">
          {t("channels.metaPages.formTitle")}
        </h3>
        <p className="text-muted-foreground text-sm">
          {t("channels.metaPages.formHint")}
        </p>
      </div>
      {formError ? (
        <p role="alert" className="text-destructive text-sm">
          {formError}
        </p>
      ) : null}
      {agentsReady && agents.length === 0 ? (
        <p className="text-muted-foreground text-sm">
          {t("channels.website.empty")}
        </p>
      ) : null}

      <div className="flex flex-col gap-1.5 sm:max-w-sm">
        <Label htmlFor="meta-page-agentId">{t("channels.fields.agent")}</Label>
        <Select
          items={agentItems}
          value={agentId || null}
          onValueChange={(next) => {
            setAgentId(next ?? "");
            setAgentMissing(false);
          }}
        >
          <SelectTrigger
            id="meta-page-agentId"
            aria-invalid={agentMissing ? true : undefined}
            aria-describedby={
              agentMissing ? "meta-page-agentId-error" : undefined
            }
          >
            <SelectValue placeholder={t("channels.fields.agentPlaceholder")} />
          </SelectTrigger>
          <SelectContent align="start">
            {agentItems.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {agentMissing ? (
          <p
            id="meta-page-agentId-error"
            role="alert"
            className="text-destructive text-xs"
          >
            {t("channels.metaPages.agentRequired")}
          </p>
        ) : null}
      </div>

      <div className="flex flex-wrap gap-2">
        <Button
          type="submit"
          size="sm"
          disabled={!oauthConfigured || start.isPending}
        >
          {start.isPending ? (
            <Spinner aria-hidden="true" />
          ) : (
            <Icons.Plug aria-hidden="true" />
          )}
          {t("channels.metaPages.connect")}
        </Button>
        {simulatorEnabled ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={addTestPage.isPending}
            onClick={createTestPage}
          >
            {addTestPage.isPending ? (
              <Spinner aria-hidden="true" />
            ) : (
              <Icons.Plus aria-hidden="true" />
            )}
            {t("channels.metaPages.addTestPage")}
          </Button>
        ) : null}
      </div>
    </form>
  );
}

function PageRow({
  organizationId,
  page,
  agentName,
}: {
  organizationId: string;
  page: MetaPage;
  agentName: string | undefined;
}) {
  const { t } = useTranslation("dashboard");
  const queryClient = useQueryClient();
  const errorText = useChannelsErrorText();
  const name = page.pageName ?? t("channels.metaPages.unnamed");
  const links = metaPageLinks(page);
  const disconnect = useMutation({
    ...channels.mutations.disconnectMetaPage,
    onSuccess: async (data) => {
      toast.add(
        data.unsubscribed
          ? { title: t("channels.metaPages.disconnected"), type: "success" }
          : { title: t("channels.metaPages.unsubscribeLeft"), type: "warning" },
      );
      await queryClient.invalidateQueries({
        queryKey: channels.queries.metaPages(organizationId).queryKey,
      });
    },
    onError: (error) => {
      toast.add({ title: errorText(error), type: "error" });
    },
  });

  return (
    <li className="flex flex-col gap-3 rounded-lg border p-3">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-2">
            {links.facebook ? (
              <a
                href={links.facebook}
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium break-all underline-offset-4 hover:underline"
                aria-label={t("channels.metaPages.openFacebook", { name })}
              >
                <bdi>{name}</bdi>
              </a>
            ) : (
              <bdi className="font-medium">{name}</bdi>
            )}
            <Badge
              variant={page.status === "connected" ? "success" : "secondary"}
            >
              {page.status === "connected"
                ? t("channels.status.connected")
                : t("channels.metaPages.pending")}
            </Badge>
            {page.sandbox ? (
              <Badge variant="outline">
                {t("channels.metaPages.testPage")}
              </Badge>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <Badge variant="secondary">
              <Icons.MessagesSquare aria-hidden="true" />
              {t("channels.metaPages.messenger")}
            </Badge>
            {page.instagramAccountId ? (
              <Badge variant="secondary">
                <Icons.Camera aria-hidden="true" />
                {t("channels.metaPages.instagram")}
                {page.instagramUsername ? (
                  links.instagram ? (
                    <a
                      href={links.instagram}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="underline-offset-4 hover:underline"
                      aria-label={t("channels.metaPages.openInstagram", {
                        username: page.instagramUsername,
                      })}
                    >
                      <bdi dir="ltr">@{page.instagramUsername}</bdi>
                    </a>
                  ) : (
                    <bdi dir="ltr">@{page.instagramUsername}</bdi>
                  )
                ) : null}
              </Badge>
            ) : null}
          </div>
          <p className="text-muted-foreground text-sm">
            {t("channels.whatsapp.routedTo")}{" "}
            <bdi>{agentName ?? t("channels.whatsapp.unknownAgent")}</bdi>
          </p>
        </div>
        <ConfirmAction
          trigger={
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={disconnect.isPending}
            >
              {disconnect.isPending ? (
                <Spinner aria-hidden="true" />
              ) : (
                <Icons.Plug aria-hidden="true" />
              )}
              {t("channels.metaPages.disconnect")}
            </Button>
          }
          title={t("channels.metaPages.disconnectTitle", { name })}
          description={t("channels.metaPages.disconnectBody")}
          confirmLabel={t("channels.metaPages.disconnect")}
          destructive
          pending={disconnect.isPending}
          onConfirm={() =>
            disconnect.mutate({ organizationId, channelId: page.id })
          }
        />
      </div>
      {page.sandbox && page.status !== "disabled" ? (
        <TestMessageForm
          organizationId={organizationId}
          page={page}
          name={name}
        />
      ) : null}
    </li>
  );
}

/** Simulator only: a customer DM to a test Page, through the real pipeline. */
function TestMessageForm({
  organizationId,
  page,
  name,
}: {
  organizationId: string;
  page: MetaPage;
  name: string;
}) {
  const { t } = useTranslation("dashboard");
  const errorText = useChannelsErrorText();
  const id = useId();
  const [platform, setPlatform] = useState<Platform>("messenger");
  const [text, setText] = useState("");
  const [missing, setMissing] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [reply, setReply] = useState<string | null | undefined>(undefined);
  const simulate = useMutation(channels.mutations.simulateMeta);

  const platforms: Platform[] = page.instagramAccountId
    ? ["messenger", "instagram"]
    : ["messenger"];
  const items = platforms.map((value) => ({
    value,
    label: t(`channels.metaPages.${value}`),
  }));

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!text.trim()) {
      setMissing(true);
      document.getElementById(`${id}-text`)?.focus();
      return;
    }
    setFailure(null);
    simulate.mutate(
      { organizationId, channelId: page.id, platform, text },
      {
        onSuccess: (data) => {
          setReply(data.reply?.content ?? null);
          setText("");
        },
        onError: (error) => setFailure(errorText(error)),
      },
    );
  };

  return (
    <form
      onSubmit={submit}
      noValidate
      aria-label={t("channels.metaPages.test.formLabel", { name })}
      className="bg-muted/40 flex flex-col gap-3 rounded-md p-3"
    >
      <div className="grid gap-3 sm:grid-cols-[10rem_1fr]">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}-platform`}>
            {t("channels.metaPages.test.platform")}
          </Label>
          <Select
            items={items}
            value={platform}
            onValueChange={(next) =>
              setPlatform(next === "instagram" ? "instagram" : "messenger")
            }
          >
            <SelectTrigger id={`${id}-platform`}>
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
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}-text`}>
            {t("channels.metaPages.test.text")}
          </Label>
          <Input
            id={`${id}-text`}
            dir="auto"
            autoComplete="off"
            maxLength={2000}
            value={text}
            aria-invalid={missing ? true : undefined}
            aria-describedby={missing ? `${id}-text-error` : undefined}
            onChange={(e) => {
              setText(e.target.value);
              setMissing(false);
            }}
          />
          {missing ? (
            <p
              id={`${id}-text-error`}
              role="alert"
              className="text-destructive text-xs"
            >
              {t("channels.metaPages.test.textRequired")}
            </p>
          ) : null}
        </div>
      </div>
      {failure ? (
        <p role="alert" className="text-destructive text-sm">
          {failure}
        </p>
      ) : null}
      {reply !== undefined ? (
        <div role="status" className="flex flex-col gap-1 text-sm">
          <span className="text-muted-foreground text-xs">
            {t("channels.metaPages.test.reply")}
          </span>
          <p dir="auto">{reply ?? t("channels.metaPages.test.noReply")}</p>
        </div>
      ) : null}
      <div>
        <Button type="submit" size="sm" disabled={simulate.isPending}>
          {simulate.isPending ? (
            <Spinner aria-hidden="true" />
          ) : (
            <Icons.SendHorizontal
              aria-hidden="true"
              className="rtl:-scale-x-100"
            />
          )}
          {t("channels.metaPages.test.send")}
        </Button>
      </div>
    </form>
  );
}
