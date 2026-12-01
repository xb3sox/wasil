import { Bubble, BubbleContent } from "@workspace/ui-web/bubble";
import { Icons } from "@workspace/ui-web/icons";
import {
  Message,
  MessageContent,
  MessageHeader,
} from "@workspace/ui-web/message";

import { getTranslation } from "~/lib/i18n";
import { MockFrame, SourceChip } from "~/modules/marketing/home/primitives";

/**
 * Product proof beside the sign-in form (lg+ only): one static exchange from
 * the landing demo, with sample data and the same "illustrative" caption.
 * Readable by assistive tech (named by the frame and its caption) and holds
 * nothing focusable, so Tab goes straight to the form.
 */
export const AuthChatVignette = async () => {
  const { t } = await getTranslation({ ns: "marketing" });

  return (
    <figure
      data-testid="auth-chat-vignette"
      className="flex w-full max-w-md flex-col gap-3"
    >
      <MockFrame label={t("landing.demo.label")}>
        <div className="flex items-center gap-3 border-be px-4 py-3">
          <span
            aria-hidden
            className="bg-primary text-primary-foreground flex size-9 shrink-0 items-center justify-center rounded-full"
          >
            <Icons.MessageCircle className="size-4.5" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">
              {t("landing.demo.agentName")}
            </p>
            <p className="text-muted-foreground truncate text-xs">
              {t("landing.demo.online")}
            </p>
          </div>
          <span className="bg-ai text-ai-foreground shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium">
            {t("landing.demo.aiChip")}
          </span>
        </div>

        <div className="flex flex-col gap-4 px-4 py-5">
          <Message align="end">
            <MessageContent>
              <MessageHeader className="sr-only">
                {t("landing.demo.customer")}
              </MessageHeader>
              <Bubble variant="secondary" align="end">
                <BubbleContent className="text-sm">
                  <p dir="auto">{t("landing.demo.q1")}</p>
                </BubbleContent>
              </Bubble>
            </MessageContent>
          </Message>
          <Message align="start">
            <MessageContent className="gap-2">
              <MessageHeader className="gap-1.5 px-1">
                <Icons.Bot aria-hidden className="size-3.5" />
                <span>{t("landing.demo.aiChip")}</span>
              </MessageHeader>
              <Bubble variant="muted" className="max-w-[88%]">
                <BubbleContent className="bg-ai! text-ai-foreground! text-sm">
                  <p dir="auto">{t("landing.demo.a1")}</p>
                </BubbleContent>
              </Bubble>
              <SourceChip
                label={t("landing.demo.source")}
                name={t("landing.demo.sourceName")}
                className="ms-1"
              />
            </MessageContent>
          </Message>
        </div>
      </MockFrame>
      <figcaption className="flex items-center justify-center gap-1.5 text-center text-xs text-(--stage-indigo-ink)">
        <Icons.Info aria-hidden className="size-3.5 shrink-0" />
        {t("landing.demo.caption")}
      </figcaption>
    </figure>
  );
};
