"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import { useMemo, useState } from "react";
import { Streamdown } from "streamdown";

import { useTranslation } from "@workspace/i18n";
import { Bubble, BubbleContent } from "@workspace/ui-web/bubble";
import { Button } from "@workspace/ui-web/button";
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

import type { KeyboardEvent } from "react";

export function PlaygroundView({ agentId }: { agentId: string }) {
  const { t } = useTranslation("dashboard");
  const { activeOrganization } = useActiveOrganization();
  const orgId = activeOrganization?.id ?? "";
  const [input, setInput] = useState("");
  const [strictGrounding, setStrictGrounding] = useState(false);

  const transport = useMemo(
    () =>
      new DefaultChatTransport({
        api: `/api/organizations/${orgId}/agents/${agentId}/chat/stream`,
        body: {
          minScoreThreshold: strictGrounding ? 0.75 : 0.15,
        },
      }),
    [orgId, agentId, strictGrounding],
  );

  const { messages, sendMessage, status, error, regenerate } = useChat({
    transport,
  });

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

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      submit(input);
    }
  };

  return (
    <div className="mx-auto flex h-[calc(100svh-14rem)] w-full max-w-3xl flex-col gap-4">
      <div className="flex items-center justify-between rounded-lg border px-4 py-2">
        <div className="flex flex-col">
          <Label htmlFor="strict-grounding-toggle" className="font-medium">
            {t("agents.strictToggle")}
          </Label>
          <span className="text-muted-foreground text-xs">
            {t("agents.strictHint")}
          </span>
        </div>
        <Switch
          id="strict-grounding-toggle"
          checked={strictGrounding}
          onCheckedChange={setStrictGrounding}
        />
      </div>

      {error && (
        <div
          role="alert"
          className="border-destructive/50 bg-destructive/10 text-destructive flex items-center justify-between rounded-lg border px-4 py-2 text-sm"
        >
          <span>{error.message}</span>
          <Button variant="outline" size="sm" onClick={() => void regenerate()}>
            {t("agents.retry")}
          </Button>
        </div>
      )}

      <MessageScrollerProvider autoScroll>
        <MessageScroller>
          <MessageScrollerViewport>
            <MessageScrollerContent className="gap-4 py-2">
              {messagesToDisplay.length === 0 && !isLoading ? (
                <div className="text-muted-foreground flex flex-1 flex-col items-center justify-center py-12 text-center text-sm">
                  <Icons.MessageCircle className="mb-2 size-8 opacity-60" />
                  <p>{t("agents.playgroundEmpty")}</p>
                </div>
              ) : (
                messagesToDisplay.map((msg) => {
                  const isUser = msg.role === "user";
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
                          <Bubble variant={isUser ? "muted" : "ghost"}>
                            <BubbleContent>
                              {isUser ? (
                                text
                              ) : (
                                <div className="typeset typeset-chat">
                                  <Streamdown>{text}</Streamdown>
                                </div>
                              )}
                            </BubbleContent>
                          </Bubble>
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

      <InputGroup>
        <InputGroupTextarea
          aria-label="Playground message"
          placeholder="Ask your agent a question..."
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
        />
        <InputGroupAddon align="inline-end">
          <InputGroupButton
            aria-label="Send message"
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
