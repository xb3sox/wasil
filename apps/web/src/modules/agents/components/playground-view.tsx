"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import { useCallback, useEffect, useMemo, useState } from "react";
import * as z from "zod";

import { useTranslation } from "@workspace/i18n";
import { cn } from "@workspace/ui";
import { Badge } from "@workspace/ui-web/badge";
import { Button } from "@workspace/ui-web/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@workspace/ui-web/card";
import { Icons } from "@workspace/ui-web/icons";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupTextarea,
} from "@workspace/ui-web/input-group";
import { Label } from "@workspace/ui-web/label";
import { Message, MessageContent } from "@workspace/ui-web/message";
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport,
} from "@workspace/ui-web/message-scroller";
import { Skeleton } from "@workspace/ui-web/skeleton";
import { Switch } from "@workspace/ui-web/switch";

import { useActiveOrganization } from "~/modules/organization/hooks/use-active-organization";

import { useApiErrorText } from "../hooks/use-api-error-text";
import { apiErrorFromChatError } from "../lib/api-error";
import { ChatMessage, ChatReplyAnnouncer, lastReply } from "./chat-message";

import type { UIMessage } from "ai";
import type { KeyboardEvent } from "react";

const messageSourceSchema = z.object({
  id: z.string(),
  citationIndex: z.number(),
  quotedContent: z.string(),
  similarityScore: z.number(),
  sourceName: z.string().nullable(),
  pageNumber: z.number().nullable(),
});

const conversationDetailSchema = z.object({
  messages: z.array(
    z.object({
      id: z.string(),
      senderType: z.enum(["visitor", "agent", "human"]),
      content: z.string(),
      sources: z.array(messageSourceSchema).optional(),
    }),
  ),
});

type CitationSource = z.infer<typeof messageSourceSchema>;

export function PlaygroundView({
  agentId,
  suggestions = [],
  className,
}: {
  agentId: string;
  /** Starter questions shown while the conversation is empty. */
  suggestions?: string[];
  className?: string;
}) {
  const { t, i18n } = useTranslation("dashboard");
  const errorText = useApiErrorText();
  // Server notices (a timed-out turn) follow this page's language.
  const locale = i18n.language;
  const { activeOrganization } = useActiveOrganization();
  const orgId = activeOrganization?.id ?? "";
  const storageKey = `wasil:playground:${orgId}:${agentId}`;

  const [input, setInput] = useState("");
  const [strictGrounding, setStrictGrounding] = useState(false);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [turnSources, setTurnSources] = useState<CitationSource[][]>([]);
  const [selectedCitation, setSelectedCitation] =
    useState<CitationSource | null>(null);

  const fetchConversationDetails = useCallback(
    async (convId: string): Promise<UIMessage[]> => {
      if (!orgId) return [];
      const res = await fetch(
        `/api/organizations/${orgId}/agents/${agentId}/chat/conversations/${convId}`,
        { credentials: "include" },
      );
      if (!res.ok) return [];
      const parsed = conversationDetailSchema.safeParse(await res.json());
      if (!parsed.success) return [];

      const byAssistantTurn: CitationSource[][] = [];
      const uiMsgs: UIMessage[] = parsed.data.messages.map((m) => {
        if (m.senderType !== "visitor") {
          byAssistantTurn.push(m.sources ?? []);
        }
        return {
          id: m.id,
          role: m.senderType === "visitor" ? "user" : "assistant",
          parts: [{ type: "text", text: m.content }],
        };
      });
      setTurnSources(byAssistantTurn);
      const latestTurnSources =
        [...byAssistantTurn].reverse().find((list) => list.length > 0) ?? [];
      setSelectedCitation((prev) => prev ?? latestTurnSources[0] ?? null);
      return uiMsgs;
    },
    [orgId, agentId],
  );

  const transport = useMemo(() => {
    const customFetch: typeof fetch = async (url, init) => {
      const currentConvId =
        conversationId ??
        (typeof window !== "undefined"
          ? window.sessionStorage.getItem(storageKey)
          : null);
      let nextInit = init;
      if (init?.body && typeof init.body === "string" && currentConvId) {
        try {
          const parsedBody = z
            .record(z.string(), z.unknown())
            .parse(JSON.parse(init.body));
          nextInit = {
            ...init,
            body: JSON.stringify({
              ...parsedBody,
              conversationId: currentConvId,
            }),
          };
        } catch {
          nextInit = init;
        }
      }
      const res = await fetch(url, nextInit);
      const headerConvId = res.headers.get("X-Conversation-Id");
      if (headerConvId) {
        setConversationId(headerConvId);
        if (typeof window !== "undefined") {
          window.sessionStorage.setItem(storageKey, headerConvId);
        }
      }
      return res;
    };

    return new DefaultChatTransport({
      api: `/api/organizations/${orgId}/agents/${agentId}/chat/stream`,
      fetch: customFetch,
      body: {
        minScoreThreshold: strictGrounding ? 0.75 : 0.25,
        locale,
      },
    });
  }, [orgId, agentId, strictGrounding, storageKey, conversationId, locale]);

  const { messages, setMessages, sendMessage, status, error, regenerate } =
    useChat({
      transport,
      onFinish: () => {
        const activeConvId =
          conversationId ??
          (typeof window !== "undefined"
            ? window.sessionStorage.getItem(storageKey)
            : null);
        if (activeConvId) {
          void fetchConversationDetails(activeConvId);
        }
      },
    });

  useEffect(() => {
    if (!orgId || typeof window === "undefined") return;
    const saved = window.sessionStorage.getItem(storageKey);
    if (!saved) return;

    let cancelled = false;
    async function hydrate() {
      const hydrated = await fetchConversationDetails(saved!);
      if (cancelled) return;
      setConversationId(saved);
      if (hydrated.length > 0) {
        setMessages(hydrated);
      }
    }
    void hydrate();

    return () => {
      cancelled = true;
    };
  }, [orgId, storageKey, fetchConversationDetails, setMessages]);

  if (!orgId) {
    return <Skeleton className="h-96 w-full" />;
  }

  const messagesToDisplay = messages.filter((m) =>
    ["assistant", "user"].includes(m.role),
  );
  const isLoading = ["submitted", "streaming"].includes(status);

  const submit = (text: string) => {
    const value = text.trim();
    if (!value || isLoading) return;
    void sendMessage({ text: value });
    setInput("");
  };

  const resetConversation = () => {
    setConversationId(null);
    setMessages([]);
    setTurnSources([]);
    setSelectedCitation(null);
    if (typeof window !== "undefined") {
      window.sessionStorage.removeItem(storageKey);
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      submit(input);
    }
  };

  return (
    <div
      className={cn(
        "mx-auto flex h-[calc(100svh-14rem)] w-full max-w-3xl flex-col gap-4",
        className,
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-2">
        <div className="flex flex-col">
          <Label htmlFor="strict-grounding-toggle" className="font-medium">
            {t("agents.strictToggle")}
          </Label>
          <span className="text-muted-foreground text-xs">
            {t("agents.strictHint")}
          </span>
        </div>
        <div className="flex items-center gap-3">
          {conversationId && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={resetConversation}
            >
              {t("agents.newConversation")}
            </Button>
          )}
          <Switch
            id="strict-grounding-toggle"
            checked={strictGrounding}
            onCheckedChange={setStrictGrounding}
          />
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="border-destructive/50 bg-destructive/10 text-destructive flex items-center justify-between rounded-lg border px-4 py-2 text-sm"
        >
          <span>{chatErrorText(error, errorText)}</span>
          <Button variant="outline" size="sm" onClick={() => void regenerate()}>
            {t("agents.retry")}
          </Button>
        </div>
      )}

      <ChatReplyAnnouncer
        reply={lastReply(messagesToDisplay)}
        isStreaming={isLoading}
        hasError={status === "error"}
      />

      <MessageScrollerProvider autoScroll>
        <MessageScroller>
          <MessageScrollerViewport>
            <MessageScrollerContent className="gap-4 py-2">
              {messagesToDisplay.length === 0 && !isLoading ? (
                <div className="text-muted-foreground flex flex-1 flex-col items-center justify-center py-12 text-center text-sm">
                  <Icons.MessageCircle className="mb-2 size-8 opacity-60" />
                  <p>{t("agents.playgroundEmpty")}</p>
                  {suggestions.length > 0 && (
                    <div className="mt-4 flex flex-col items-center gap-2">
                      <p className="text-foreground text-xs font-medium">
                        {t("agents.suggestionsLabel")}
                      </p>
                      <ul className="flex flex-wrap justify-center gap-2">
                        {suggestions.map((question) => (
                          <li key={question}>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              dir="auto"
                              className="h-auto min-h-9 text-start whitespace-normal"
                              onClick={() => submit(question)}
                            >
                              {question}
                            </Button>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              ) : (
                messagesToDisplay.map((msg, msgIdx) => {
                  const isUser = msg.role === "user";
                  const assistantTurnIndex = isUser
                    ? -1
                    : messagesToDisplay
                        .slice(0, msgIdx + 1)
                        .filter((m) => m.role !== "user").length - 1;
                  const msgSources =
                    assistantTurnIndex >= 0
                      ? (turnSources[assistantTurnIndex] ?? [])
                      : [];
                  const text = msg.parts
                    .filter((part) => part.type === "text")
                    .map((part) => part.text)
                    .join("");

                  return (
                    <MessageScrollerItem
                      key={msg.id}
                      messageId={msg.id}
                      scrollAnchor={isUser}
                    >
                      <Message align={isUser ? "end" : "start"}>
                        <MessageContent>
                          <ChatMessage
                            text={text}
                            align={isUser ? "end" : "start"}
                            variant={isUser ? "muted" : "ai"}
                            markdown={!isUser}
                            streaming={!isUser}
                          />
                          {!isUser && msgSources.length > 0 && (
                            <div className="mt-2 flex flex-wrap gap-2">
                              {msgSources.map((src) => (
                                <Button
                                  key={src.id}
                                  type="button"
                                  size="sm"
                                  variant={
                                    selectedCitation?.id === src.id
                                      ? "default"
                                      : "outline"
                                  }
                                  onClick={() => setSelectedCitation(src)}
                                >
                                  <bdi>{`[${src.citationIndex}]`}</bdi>
                                  <bdi>{src.sourceName ?? ""}</bdi>
                                  {src.pageNumber ? (
                                    <Badge variant="secondary" className="ms-1">
                                      {`p.${src.pageNumber}`}
                                    </Badge>
                                  ) : null}
                                </Button>
                              ))}
                            </div>
                          )}
                        </MessageContent>
                      </Message>
                    </MessageScrollerItem>
                  );
                })
              )}
            </MessageScrollerContent>
          </MessageScrollerViewport>
          <MessageScrollerButton />
        </MessageScroller>
      </MessageScrollerProvider>

      {selectedCitation && (
        <Card>
          <CardHeader className="py-3">
            <CardTitle className="text-sm font-medium">
              {t("agents.citationsHeading")}
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-2 pb-3">
            <blockquote className="bg-muted text-muted-foreground rounded border-s-2 p-2 text-xs">
              {selectedCitation.quotedContent}
            </blockquote>
          </CardContent>
        </Card>
      )}

      <InputGroup>
        <InputGroupTextarea
          aria-label={t("agents.messageLabel")}
          placeholder={t("agents.messagePlaceholder")}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
        />
        <InputGroupAddon align="inline-end">
          <InputGroupButton
            aria-label={t("agents.sendMessage")}
            variant="default"
            size="icon-sm"
            disabled={!input.trim() || isLoading}
            onClick={() => submit(input)}
          >
            <Icons.SendHorizontal className="size-4" />
          </InputGroupButton>
        </InputGroupAddon>
      </InputGroup>
    </div>
  );
}

/** A refused request (spend cap, quota) in the page's language. */
function chatErrorText(error: Error, errorText: (error: unknown) => string) {
  const apiError = apiErrorFromChatError(error);
  return apiError ? errorText(apiError) : error.message;
}
