"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, useSyncExternalStore } from "react";
import * as z from "zod";

import { MemberRole } from "@workspace/auth";
import { useTranslation } from "@workspace/i18n";
import { Alert, AlertDescription, AlertTitle } from "@workspace/ui-web/alert";
import { Badge } from "@workspace/ui-web/badge";
import { Button, buttonVariants } from "@workspace/ui-web/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@workspace/ui-web/card";
import { Checkbox } from "@workspace/ui-web/checkbox";
import { Icons } from "@workspace/ui-web/icons";
import { Input } from "@workspace/ui-web/input";
import { Label } from "@workspace/ui-web/label";
import { Skeleton } from "@workspace/ui-web/skeleton";
import { Spinner } from "@workspace/ui-web/spinner";
import { Switch } from "@workspace/ui-web/switch";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@workspace/ui-web/tabs";
import { toast } from "@workspace/ui-web/toast";

import { authClient } from "~/lib/auth/client";
import { formatRelativeTime } from "~/modules/inbox/lib/format";
import { useActiveOrganization } from "~/modules/organization/hooks/use-active-organization";

import {
  buildEmbedSnippet,
  buildHostedChatUrl,
  isValidDomain,
  normalizeDomainInput,
} from "../lib/deploy";
import {
  DEFAULT_PRE_CHAT_SETTING,
  hasEnabledField,
  PRE_CHAT_KEYS,
  preChatSettingSchema,
} from "../lib/pre-chat";
import { CopyButton } from "./copy-button";

import type { PreChatKey, PreChatSetting } from "../lib/pre-chat";

const agentSchema = z.object({
  agent: z.object({
    id: z.string(),
    name: z.string(),
    slug: z.string(),
    status: z.string(),
    currentReleaseId: z.string().nullable(),
  }),
});

const domainsSchema = z.object({
  domains: z.array(z.object({ id: z.string(), domain: z.string() })),
});

const activitySchema = z.object({ lastConversationAt: z.string().nullable() });

const GUIDES = [
  "html",
  "wordpress",
  "shopify",
  "salla",
  "zid",
  "webflow",
] as const;
const GENERIC_NOTE_GUIDES = new Set<string>(["salla", "zid"]);
const STEPS = ["step1", "step2", "step3", "step4"] as const;

type DomainErrorKey =
  | "domainExists"
  | "domainForbidden"
  | "domainInvalid"
  | "domainError";

class DomainRequestError extends Error {
  constructor(readonly key: DomainErrorKey) {
    super(key);
  }
}

const subscribeNothing = () => () => undefined;
const readOrigin = () => window.location.origin;
const serverOrigin = () => "";

function ErrorRow({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  const { t } = useTranslation("dashboard");
  return (
    <div className="border-destructive/30 flex items-center justify-between gap-3 rounded-lg border p-3">
      <p className="text-destructive text-sm">{message}</p>
      <Button variant="outline" size="sm" onClick={onRetry}>
        {t("agents.retry")}
      </Button>
    </div>
  );
}

export function CodeBlock({ code, label }: { code: string; label: string }) {
  return (
    <pre
      dir="ltr"
      aria-label={label}
      className="bg-muted text-foreground rounded-lg border p-3 text-start font-mono text-xs leading-relaxed break-all whitespace-pre-wrap"
    >
      <code>{code}</code>
    </pre>
  );
}

function StatusCard({ orgId, agentId }: { orgId: string; agentId: string }) {
  const { t, i18n } = useTranslation("dashboard");
  const query = useQuery({
    queryKey: ["widget-activity", orgId, agentId],
    enabled: !!orgId && !!agentId,
    queryFn: async () => {
      const res = await fetch(
        `/api/organizations/${orgId}/agents/${agentId}/widget-activity`,
        { credentials: "include" },
      );
      if (!res.ok) throw new Error(`Failed to load status (${res.status})`);
      return activitySchema.parse(await res.json());
    },
  });

  const last = query.data?.lastConversationAt ?? null;

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("agents.deploy.statusTitle")}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {query.isPending ? (
          <Skeleton className="h-10 w-full" />
        ) : query.isError ? (
          <ErrorRow
            message={t("agents.deploy.statusError")}
            onRetry={() => void query.refetch()}
          />
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-col gap-1">
              <div>
                {last ? (
                  <Badge variant="default">
                    {t("agents.deploy.statusDetected", {
                      time: formatRelativeTime(last, i18n.language),
                    })}
                  </Badge>
                ) : (
                  <Badge variant="secondary">
                    {t("agents.deploy.statusNotDetected")}
                  </Badge>
                )}
              </div>
              <p className="text-muted-foreground text-sm">
                {last
                  ? t("agents.deploy.statusDetectedHint")
                  : t("agents.deploy.statusNotDetectedHint")}
              </p>
            </div>
            <Button
              variant="outline"
              size="sm"
              disabled={query.isFetching}
              onClick={() => void query.refetch()}
            >
              {query.isFetching && <Spinner />}
              {query.isFetching
                ? t("agents.deploy.checking")
                : t("agents.deploy.checkAgain")}
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function DomainsCard({
  orgId,
  agentId,
  canEdit,
  roleKnown,
}: {
  orgId: string;
  agentId: string;
  canEdit: boolean;
  roleKnown: boolean;
}) {
  const { t } = useTranslation("dashboard");
  const queryClient = useQueryClient();
  const [value, setValue] = useState("");
  const [error, setError] = useState<DomainErrorKey | null>(null);
  const base = (id: string) =>
    `/api/organizations/${id}/agents/${agentId}/domains`;
  const queryKey = ["agent-domains", orgId, agentId];

  const query = useQuery({
    queryKey,
    enabled: !!orgId && !!agentId,
    queryFn: async () => {
      const res = await fetch(base(orgId), { credentials: "include" });
      if (!res.ok) throw new Error(`Failed to load domains (${res.status})`);
      return domainsSchema.parse(await res.json());
    },
  });

  const addMutation = useMutation({
    mutationFn: async (domain: string) => {
      const res = await fetch(base(orgId), {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ domain }),
      });
      if (res.ok) return;
      throw new DomainRequestError(
        res.status === 409
          ? "domainExists"
          : res.status === 403
            ? "domainForbidden"
            : res.status === 422
              ? "domainInvalid"
              : "domainError",
      );
    },
    onSuccess: async () => {
      setValue("");
      setError(null);
      toast.add({ title: t("agents.deploy.domainAdded"), type: "success" });
      await queryClient.invalidateQueries({ queryKey });
    },
    onError: (e: Error) => {
      setError(e instanceof DomainRequestError ? e.key : "domainError");
    },
  });

  const removeMutation = useMutation({
    mutationFn: async (domainId: string) => {
      const res = await fetch(`${base(orgId)}/${domainId}`, {
        method: "DELETE",
        credentials: "include",
      });
      if (!res.ok) {
        throw new DomainRequestError(
          res.status === 403 ? "domainForbidden" : "domainError",
        );
      }
    },
    onSuccess: async () => {
      toast.add({ title: t("agents.deploy.domainRemoved"), type: "success" });
      await queryClient.invalidateQueries({ queryKey });
    },
    onError: (e: Error) => {
      toast.add({
        title: t(
          `agents.deploy.${e instanceof DomainRequestError ? e.key : "domainError"}`,
        ),
        type: "error",
      });
    },
  });

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const domain = normalizeDomainInput(value);
    if (!isValidDomain(domain)) {
      setError("domainInvalid");
      return;
    }
    setError(null);
    addMutation.mutate(domain);
  };

  const errorId = "deploy-domain-error";

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("agents.deploy.domainsTitle")}</CardTitle>
        <CardDescription>
          {t("agents.deploy.domainsDescription")}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {query.isPending ? (
          <Skeleton className="h-16 w-full" />
        ) : query.isError ? (
          <ErrorRow
            message={t("agents.deploy.loadError")}
            onRetry={() => void query.refetch()}
          />
        ) : query.data.domains.length === 0 ? (
          <p className="text-muted-foreground text-sm">
            {t("agents.deploy.domainsEmpty")}
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {query.data.domains.map((item) => (
              <li
                key={item.id}
                className="flex items-center justify-between gap-3 rounded-lg border p-2 ps-3"
              >
                <code dir="ltr" className="font-mono text-sm break-all">
                  {item.domain}
                </code>
                {canEdit && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label={t("agents.deploy.removeDomain", {
                      domain: item.domain,
                    })}
                    disabled={removeMutation.isPending}
                    onClick={() => removeMutation.mutate(item.id)}
                  >
                    <Icons.Trash aria-hidden="true" />
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}

        {canEdit ? (
          <form onSubmit={submit} noValidate className="flex flex-col gap-2">
            <Label htmlFor="deploy-domain">
              {t("agents.deploy.domainLabel")}
            </Label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Input
                id="deploy-domain"
                dir="ltr"
                inputMode="url"
                autoComplete="off"
                value={value}
                placeholder={t("agents.deploy.domainPlaceholder")}
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? errorId : undefined}
                onChange={(e) => {
                  setValue(e.target.value);
                  setError(null);
                }}
              />
              <Button type="submit" disabled={addMutation.isPending}>
                {addMutation.isPending
                  ? t("agents.deploy.addingDomain")
                  : t("agents.deploy.addDomain")}
              </Button>
            </div>
            {error && (
              <p id={errorId} role="alert" className="text-destructive text-sm">
                {t(`agents.deploy.${error}`)}
              </p>
            )}
            <p className="text-muted-foreground text-xs">
              {t("agents.deploy.domainsHint")}
            </p>
          </form>
        ) : (
          roleKnown && (
            <p className="text-muted-foreground text-sm">
              {t("agents.deploy.domainsReadOnly")}
            </p>
          )
        )}
      </CardContent>
    </Card>
  );
}

const preChatQuerySchema = z.object({
  agent: z.object({ preChatForm: preChatSettingSchema }),
});

/**
 * Own query key: the shared ["agent", …] cache is filled by other views
 * whose schemas drop `preChatForm`.
 */
function PreChatFormCard({
  orgId,
  agentId,
  canEdit,
}: {
  orgId: string;
  agentId: string;
  canEdit: boolean;
}) {
  const { t } = useTranslation("dashboard");
  const query = useQuery({
    queryKey: ["agent-pre-chat", orgId, agentId],
    enabled: !!orgId && !!agentId,
    queryFn: async () => {
      const res = await fetch(`/api/organizations/${orgId}/agents/${agentId}`, {
        credentials: "include",
      });
      if (!res.ok) throw new Error(`Failed to load agent (${res.status})`);
      return (
        preChatQuerySchema.parse(await res.json()).agent.preChatForm ?? null
      );
    },
  });

  if (query.isPending) return <Skeleton className="h-64 w-full" />;
  if (query.isError) {
    return (
      <ErrorRow
        message={t("agents.deploy.loadError")}
        onRetry={() => void query.refetch()}
      />
    );
  }
  return (
    <PreChatFormEditor
      key={JSON.stringify(query.data)}
      orgId={orgId}
      agentId={agentId}
      saved={query.data}
      canEdit={canEdit}
    />
  );
}

function PreChatFormEditor({
  orgId,
  agentId,
  saved,
  canEdit,
}: {
  orgId: string;
  agentId: string;
  saved: PreChatSetting | null;
  canEdit: boolean;
}) {
  const { t } = useTranslation("dashboard");
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<PreChatSetting>(
    saved ?? DEFAULT_PRE_CHAT_SETTING,
  );
  const noField = draft.enabled && !hasEnabledField(draft);

  const mutation = useMutation({
    mutationFn: async (preChatForm: PreChatSetting) => {
      const res = await fetch(`/api/organizations/${orgId}/agents/${agentId}`, {
        method: "PATCH",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ preChatForm }),
      });
      if (!res.ok) throw new Error(`Failed to save (${res.status})`);
    },
    onSuccess: async () => {
      toast.add({ title: t("agents.preChat.saved"), type: "success" });
      await queryClient.invalidateQueries({
        queryKey: ["agent-pre-chat", orgId, agentId],
      });
    },
    onError: () => {
      toast.add({ title: t("agents.preChat.saveError"), type: "error" });
    },
  });

  const setField = (
    key: PreChatKey,
    patch: Partial<PreChatSetting["fields"][PreChatKey]>,
  ) =>
    setDraft((prev) => {
      const next = { ...prev.fields[key], ...patch };
      // A field that is not asked for cannot be required.
      if (!next.enabled) next.required = false;
      return { ...prev, fields: { ...prev.fields, [key]: next } };
    });

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("agents.preChat.title")}</CardTitle>
        <CardDescription>{t("agents.preChat.description")}</CardDescription>
      </CardHeader>
      <CardContent>
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (!noField && !mutation.isPending) mutation.mutate(draft);
          }}
        >
          <div className="flex items-center justify-between gap-3">
            <Label htmlFor="prechat-enabled">
              {t("agents.preChat.enable")}
            </Label>
            <Switch
              id="prechat-enabled"
              checked={draft.enabled}
              disabled={!canEdit}
              onCheckedChange={(enabled) =>
                setDraft((prev) => ({ ...prev, enabled }))
              }
            />
          </div>
          <fieldset
            disabled={!canEdit || !draft.enabled}
            aria-describedby={noField ? "prechat-no-field" : undefined}
            className="flex flex-col gap-3 disabled:opacity-60"
          >
            <legend className="mb-2 text-sm font-medium">
              {t("agents.preChat.fieldsLegend")}
            </legend>
            {PRE_CHAT_KEYS.map((key) => {
              const field = draft.fields[key];
              return (
                <div
                  key={key}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3"
                >
                  <div className="flex items-center gap-2">
                    <Checkbox
                      id={`prechat-${key}`}
                      checked={field.enabled}
                      disabled={!canEdit || !draft.enabled}
                      onCheckedChange={(checked) =>
                        setField(key, { enabled: checked })
                      }
                    />
                    <Label htmlFor={`prechat-${key}`}>
                      {t(`agents.preChat.fields.${key}`)}
                    </Label>
                  </div>
                  <div className="flex items-center gap-2">
                    <Checkbox
                      id={`prechat-${key}-required`}
                      checked={field.required}
                      disabled={!canEdit || !draft.enabled || !field.enabled}
                      onCheckedChange={(checked) =>
                        setField(key, { required: checked })
                      }
                    />
                    <Label
                      htmlFor={`prechat-${key}-required`}
                      className="text-muted-foreground"
                    >
                      {/* Named per field for screen readers ("Email: required"). */}
                      <span className="sr-only">
                        {t("agents.preChat.requiredFor", {
                          field: t(`agents.preChat.fields.${key}`),
                        })}
                      </span>
                      <span aria-hidden="true">
                        {t("agents.preChat.required")}
                      </span>
                    </Label>
                  </div>
                </div>
              );
            })}
          </fieldset>
          {noField && (
            <p
              id="prechat-no-field"
              role="alert"
              className="text-destructive text-sm"
            >
              {t("agents.preChat.noField")}
            </p>
          )}
          <p className="text-muted-foreground text-xs">
            {t("agents.preChat.privacyHint")}
          </p>
          {canEdit && (
            <Button
              type="submit"
              className="w-fit"
              disabled={mutation.isPending || noField}
            >
              {mutation.isPending && <Spinner aria-hidden />}
              {mutation.isPending
                ? t("agents.preChat.saving")
                : t("agents.preChat.save")}
            </Button>
          )}
        </form>
      </CardContent>
    </Card>
  );
}

function GuidesCard() {
  const { t } = useTranslation("dashboard");
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("agents.deploy.guidesTitle")}</CardTitle>
        <CardDescription>
          {t("agents.deploy.guidesDescription")}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Tabs defaultValue="html">
          <div className="overflow-x-auto overflow-y-hidden">
            <TabsList className="w-max">
              {GUIDES.map((id) => (
                <TabsTrigger key={id} value={id}>
                  {t(`agents.deploy.guides.${id}.name`)}
                </TabsTrigger>
              ))}
            </TabsList>
          </div>
          {GUIDES.map((id) => (
            <TabsContent
              key={id}
              value={id}
              className="flex flex-col gap-3 pt-2"
            >
              {GENERIC_NOTE_GUIDES.has(id) && (
                <Badge variant="secondary" className="w-fit">
                  {t("agents.deploy.genericNote")}
                </Badge>
              )}
              <ol className="flex list-decimal flex-col gap-2 ps-5 text-sm">
                {STEPS.map((step) => (
                  <li key={step}>{t(`agents.deploy.guides.${id}.${step}`)}</li>
                ))}
              </ol>
            </TabsContent>
          ))}
        </Tabs>
      </CardContent>
    </Card>
  );
}

export function DeployView({ agentId }: { agentId: string }) {
  const { t, i18n } = useTranslation("dashboard");
  const { activeOrganization, activeMember } = useActiveOrganization();
  const orgId = activeOrganization?.id ?? "";
  const orgSlug = activeOrganization?.slug ?? "";
  const origin = useSyncExternalStore(
    subscribeNothing,
    readOrigin,
    serverOrigin,
  );

  const agentQuery = useQuery({
    queryKey: ["agent", orgId, agentId],
    enabled: !!orgId && !!agentId,
    queryFn: async () => {
      const res = await fetch(`/api/organizations/${orgId}/agents/${agentId}`, {
        credentials: "include",
      });
      if (!res.ok) throw new Error("Failed to load agent");
      return agentSchema.parse(await res.json());
    },
  });

  const canEdit = authClient.organization.checkRolePermission({
    permissions: { agent: ["update"] },
    role: activeMember?.role ?? MemberRole.MEMBER,
  });

  if (agentQuery.isError) {
    return (
      <ErrorRow
        message={t("agents.deploy.loadError")}
        onRetry={() => void agentQuery.refetch()}
      />
    );
  }

  if (agentQuery.isPending || !origin) {
    return (
      <div className="flex flex-col gap-4">
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }

  const found = agentQuery.data.agent;
  const snippet = buildEmbedSnippet(origin, found.id);
  const hostedUrl = buildHostedChatUrl(
    origin,
    i18n.language,
    orgSlug,
    found.slug,
  );

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h2 className="text-lg font-semibold">{t("agents.deploy.title")}</h2>
        <p className="text-muted-foreground text-sm">
          {t("agents.deploy.description")}
        </p>
      </div>

      {found.status !== "active" && (
        <Alert variant="primary">
          <Icons.Info aria-hidden="true" />
          <AlertTitle>{t("agents.deploy.unpublishedTitle")}</AlertTitle>
          <AlertDescription>
            {t("agents.deploy.unpublishedBody")}
          </AlertDescription>
        </Alert>
      )}

      <StatusCard orgId={orgId} agentId={agentId} />

      <Card>
        <CardHeader>
          <CardTitle>{t("agents.deploy.snippetTitle")}</CardTitle>
          <CardDescription>
            {t("agents.deploy.snippetDescription")}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <CodeBlock
            code={snippet}
            label={t("agents.deploy.snippetCodeLabel")}
          />
          <div className="flex flex-wrap items-center gap-2">
            <CopyButton text={snippet} label={t("agents.deploy.copySnippet")} />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t("agents.deploy.hostedTitle")}</CardTitle>
          <CardDescription>
            {t("agents.deploy.hostedDescription")}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <CodeBlock
            code={hostedUrl}
            label={t("agents.deploy.hostedLinkLabel")}
          />
          <div className="flex flex-wrap items-center gap-2">
            <CopyButton text={hostedUrl} label={t("agents.deploy.copyLink")} />
            <a
              href={hostedUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={buttonVariants({ variant: "outline", size: "sm" })}
            >
              <Icons.ArrowUpRight
                aria-hidden="true"
                className="rtl:-scale-x-100"
              />
              {t("agents.deploy.openLink")}
            </a>
          </div>
        </CardContent>
      </Card>

      <DomainsCard
        orgId={orgId}
        agentId={agentId}
        canEdit={canEdit}
        roleKnown={!!activeMember}
      />

      <PreChatFormCard orgId={orgId} agentId={agentId} canEdit={canEdit} />

      <GuidesCard />
    </div>
  );
}
