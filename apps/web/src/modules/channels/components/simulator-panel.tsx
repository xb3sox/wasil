"use client";

import { useInfiniteQuery, useMutation } from "@tanstack/react-query";
import { useMemo, useState } from "react";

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
import { Spinner } from "@workspace/ui-web/spinner";
import { Textarea } from "@workspace/ui-web/textarea";

import { pathsConfig } from "~/config/paths";
import { TurboLink as Link } from "~/modules/common/turbo-link";
import { inbox } from "~/modules/inbox/lib/api";

import { channels } from "../lib/api";
import { deliveryKey, isValidSimulatorPhone, latestReply } from "../lib/state";
import { useChannelsErrorText } from "../lib/use-channels-error";

import type { Connection } from "../lib/api";
import type { DeliveryStatus } from "../lib/state";

interface Sent {
  conversationId: string;
  messageId: string;
  aiAnswered: boolean;
  reply: { content: string; deliveryStatus: string } | null;
}

function DeliveryBadge({ status }: { status: DeliveryStatus }) {
  const { t } = useTranslation("dashboard");
  return (
    <Badge
      variant={
        status === "failed"
          ? "destructive"
          : status === "pending"
            ? "secondary"
            : "success"
      }
    >
      {t(`channels.simulator.delivery.${status}`)}
    </Badge>
  );
}

/**
 * A test tool that only exists where the API reports the simulator as
 * available. It sends a fake inbound message through the real pipeline.
 */
export function SimulatorPanel({
  organizationId,
  organizationSlug,
  connections,
}: {
  organizationId: string;
  organizationSlug: string;
  connections: readonly Connection[];
}) {
  const { t } = useTranslation("dashboard");
  const errorText = useChannelsErrorText();
  const usable = connections.filter((c) => c.status !== "disabled");
  const [chosen, setChosen] = useState<string | null>(null);
  const connectionId =
    chosen && usable.some((c) => c.id === chosen)
      ? chosen
      : (usable.find((c) => c.sandbox) ?? usable[0])?.id;
  const [from, setFrom] = useState("+966500000123");
  const [text, setText] = useState("");
  const [fieldError, setFieldError] = useState<"from" | "text" | null>(null);
  const [sent, setSent] = useState<Sent | null>(null);
  const [failure, setFailure] = useState<string | null>(null);

  const simulate = useMutation(channels.mutations.simulate);

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!connectionId) return;
    if (!isValidSimulatorPhone(from)) {
      setFieldError("from");
      document.getElementById("sim-from")?.focus();
      return;
    }
    if (!text.trim()) {
      setFieldError("text");
      document.getElementById("sim-text")?.focus();
      return;
    }
    setFieldError(null);
    setFailure(null);
    simulate.mutate(
      { organizationId, connectionId, from, text },
      {
        onSuccess: (data) => {
          setSent({
            conversationId: data.conversationId,
            messageId: data.messageId,
            aiAnswered: data.aiAnswered,
            reply: data.reply
              ? {
                  content: data.reply.content,
                  deliveryStatus: data.reply.deliveryStatus,
                }
              : null,
          });
          setText("");
        },
        onError: (error) => setFailure(errorText(error)),
      },
    );
  };

  const items = usable.map((c) => ({
    value: c.id,
    label: `${c.displayPhoneNumber ?? c.phoneNumberId}${
      c.sandbox ? ` · ${t("channels.mode.sandbox")}` : ""
    }`,
  }));
  const selected = usable.find((c) => c.id === connectionId);

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center gap-2">
          <CardTitle>{t("channels.simulator.title")}</CardTitle>
          <Badge variant="outline">{t("channels.simulator.testTool")}</Badge>
        </div>
        <CardDescription>{t("channels.simulator.description")}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {usable.length === 0 ? (
          <p className="text-muted-foreground text-sm">
            {t("channels.simulator.noConnection")}
          </p>
        ) : (
          <form onSubmit={submit} noValidate className="flex flex-col gap-3">
            {selected && !selected.sandbox ? (
              <Alert variant="destructive">
                <Icons.TriangleAlert aria-hidden="true" />
                <AlertDescription>
                  {t("channels.simulator.liveWarning")}
                </AlertDescription>
              </Alert>
            ) : null}
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="sim-connection">
                {t("channels.simulator.connection")}
              </Label>
              <Select
                items={items}
                value={connectionId ?? null}
                onValueChange={(next) => setChosen(next)}
              >
                <SelectTrigger id="sim-connection">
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
              <Label htmlFor="sim-from">{t("channels.simulator.from")}</Label>
              <Input
                id="sim-from"
                dir="ltr"
                inputMode="tel"
                autoComplete="off"
                className="text-start"
                value={from}
                aria-invalid={fieldError === "from" ? true : undefined}
                aria-describedby={
                  fieldError === "from" ? "sim-from-error" : undefined
                }
                onChange={(e) => {
                  setFrom(e.target.value);
                  setFieldError(null);
                }}
              />
              {fieldError === "from" ? (
                <p
                  id="sim-from-error"
                  role="alert"
                  className="text-destructive text-xs"
                >
                  {t("channels.simulator.fromInvalid")}
                </p>
              ) : null}
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="sim-text">
                {t("channels.simulator.message")}
              </Label>
              <Textarea
                id="sim-text"
                dir="auto"
                rows={3}
                maxLength={4096}
                value={text}
                aria-invalid={fieldError === "text" ? true : undefined}
                aria-describedby={
                  fieldError === "text" ? "sim-text-error" : undefined
                }
                onChange={(e) => {
                  setText(e.target.value);
                  setFieldError(null);
                }}
              />
              {fieldError === "text" ? (
                <p
                  id="sim-text-error"
                  role="alert"
                  className="text-destructive text-xs"
                >
                  {t("channels.simulator.messageRequired")}
                </p>
              ) : null}
            </div>
            {failure ? (
              <p role="alert" className="text-destructive text-sm">
                {failure}
              </p>
            ) : null}
            <div>
              <Button type="submit" disabled={simulate.isPending}>
                {simulate.isPending ? (
                  <Spinner />
                ) : (
                  <Icons.SendHorizontal
                    aria-hidden="true"
                    className="rtl:-scale-x-100"
                  />
                )}
                {simulate.isPending
                  ? t("channels.simulator.sending")
                  : t("channels.simulator.send")}
              </Button>
            </div>
          </form>
        )}

        {sent ? (
          <SimulatorResult
            organizationId={organizationId}
            organizationSlug={organizationSlug}
            sent={sent}
          />
        ) : null}
      </CardContent>
    </Card>
  );
}

function SimulatorResult({
  organizationId,
  organizationSlug,
  sent,
}: {
  organizationId: string;
  organizationSlug: string;
  sent: Sent;
}) {
  const { t } = useTranslation("dashboard");
  const messages = useInfiniteQuery(
    inbox.queries.messages(organizationId, sent.conversationId),
  );
  const all = useMemo(
    () => (messages.data?.pages ?? []).flatMap((page) => page.messages),
    [messages.data],
  );
  const live = latestReply(all, sent.messageId);
  const status = deliveryKey(
    live?.deliveryStatus ?? sent.reply?.deliveryStatus ?? "pending",
  );
  const content = live?.content ?? sent.reply?.content;
  const conversationHref = pathsConfig.dashboard
    .organization(organizationSlug)
    .inbox.conversation(sent.conversationId);

  return (
    <div
      role="status"
      aria-live="polite"
      className="flex flex-col gap-3 rounded-lg border p-3"
    >
      <p className="text-sm font-medium">
        {t("channels.simulator.resultTitle")}
      </p>
      {content ? (
        <>
          <p
            dir="auto"
            className="bg-muted rounded-lg p-3 text-sm whitespace-pre-wrap"
          >
            {content}
          </p>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-muted-foreground">
              {t("channels.simulator.deliveryLabel")}
            </span>
            <DeliveryBadge status={status} />
          </div>
          <p className="text-muted-foreground text-xs">
            {status === "pending"
              ? t("channels.simulator.pendingHint")
              : status === "failed"
                ? t("channels.simulator.failedHint")
                : t("channels.simulator.sentHint")}
          </p>
        </>
      ) : (
        <Alert>
          <Icons.Info aria-hidden="true" />
          <AlertTitle>{t("channels.simulator.noReplyTitle")}</AlertTitle>
          <AlertDescription>
            {t("channels.simulator.noReplyBody")}
          </AlertDescription>
        </Alert>
      )}
      <div>
        <Link
          href={conversationHref}
          className={buttonVariants({ variant: "outline", size: "sm" })}
        >
          {t("channels.simulator.openConversation")}
          <Icons.ArrowUpRight aria-hidden="true" className="rtl:-scale-x-100" />
        </Link>
      </div>
    </div>
  );
}
