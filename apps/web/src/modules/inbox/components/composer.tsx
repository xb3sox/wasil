"use client";

import { useId, useState } from "react";

import { useTranslation } from "@workspace/i18n";
import { cn } from "@workspace/ui";
import { Button } from "@workspace/ui-web/button";
import { Icons } from "@workspace/ui-web/icons";
import { Label } from "@workspace/ui-web/label";
import { Switch } from "@workspace/ui-web/switch";
import { Textarea } from "@workspace/ui-web/textarea";

import { composerModeFor, replyAccessFor } from "../lib/state";

import type { ConversationStatus, WhatsAppThreadInfo } from "../lib/state";

const MAX_LENGTH = 4000;

const BLOCKED_KEY = {
  blocked_ai: "blockedAi",
  blocked_closed: "blockedClosed",
  blocked_external: "blockedExternal",
} as const;

export function Composer({
  status,
  whatsapp,
  isSending,
  onSend,
  templateComposer,
}: {
  status: ConversationStatus;
  whatsapp?: WhatsAppThreadInfo | null;
  isSending: boolean;
  /** Resolves when the message is stored, so the draft is only then cleared. */
  onSend: (input: { content: string; internal: boolean }) => Promise<unknown>;
  /** Shown instead of the reply box when the WhatsApp window has closed. */
  templateComposer?: React.ReactNode;
}) {
  const { t } = useTranslation("dashboard");
  // Separate drafts: a private note must never carry over into a public reply.
  const [drafts, setDrafts] = useState({ reply: "", note: "" });
  const [note, setNote] = useState(false);
  const mode = note ? "note" : "reply";
  const draft = drafts[mode];
  const toggleId = useId();
  const hintId = useId();

  const access = replyAccessFor(status);
  const blocked =
    access === "blocked_ai" ||
    access === "blocked_closed" ||
    access === "blocked_external";
  const disabled = !note && blocked;
  // Outside the WhatsApp 24h window only an approved template can be sent.
  const templateOnly =
    !note && !blocked && composerModeFor(whatsapp) === "template";
  const content = draft.trim();
  const canSend = !disabled && !isSending && content.length > 0;

  const hint = note
    ? t("inbox.composer.noteHint")
    : blocked
      ? `${t(`inbox.composer.${BLOCKED_KEY[access]}`)} ${t("inbox.composer.blockedNoteOnly")}`
      : access === "takeover"
        ? t("inbox.composer.takeoverHint")
        : null;

  const submit = async () => {
    if (!canSend) return;
    try {
      await onSend({ content, internal: note });
      // Clear only what was sent; the field is read-only while sending.
      setDrafts((d) => (d[mode] === draft ? { ...d, [mode]: "" } : d));
    } catch {
      // The draft stays so nothing typed is lost; the error toast explains.
    }
  };

  // The template picker is its own form: never nest it in the reply form,
  // and never let its submit reach the reply handler.
  const Container = templateOnly ? "div" : "form";

  return (
    <Container
      onSubmit={
        templateOnly
          ? undefined
          : (e) => {
              e.preventDefault();
              void submit();
            }
      }
      className={cn(
        "flex flex-col gap-2 border-t p-3",
        note && "bg-warning/10 border-warning/50 border-t-2",
      )}
    >
      <div className="flex items-center justify-between gap-3">
        <Label htmlFor={toggleId} className="cursor-pointer gap-2">
          <Icons.StickyNote
            aria-hidden
            className={cn(
              "size-4",
              note ? "text-warning" : "text-muted-foreground",
            )}
          />
          {t("inbox.composer.noteToggle")}
        </Label>
        <Switch
          id={toggleId}
          size="sm"
          checked={note}
          onCheckedChange={setNote}
        />
      </div>
      {whatsapp?.optedOut && !note ? (
        <p role="note" className="text-muted-foreground text-xs">
          {t("inbox.composer.optedOut")}
        </p>
      ) : null}
      {templateOnly ? (
        templateComposer
      ) : (
        <>
          <Textarea
            dir="auto"
            value={draft}
            onChange={(e) =>
              setDrafts((d) => ({ ...d, [mode]: e.target.value }))
            }
            readOnly={isSending}
            onKeyDown={(e) => {
              if (
                e.key === "Enter" &&
                !e.shiftKey &&
                !e.nativeEvent.isComposing
              ) {
                e.preventDefault();
                void submit();
              }
            }}
            disabled={disabled}
            maxLength={MAX_LENGTH}
            aria-label={
              note
                ? t("inbox.composer.noteLabel")
                : t("inbox.composer.replyLabel")
            }
            aria-describedby={hint ? hintId : undefined}
            placeholder={
              note
                ? t("inbox.composer.notePlaceholder")
                : t("inbox.composer.replyPlaceholder")
            }
            className={cn(
              "max-h-40 min-h-16",
              note && "border-warning/60 border-dashed",
            )}
          />
          <div className="flex items-start justify-between gap-3">
            <p
              id={hintId}
              className={cn(
                "text-xs",
                blocked && !note ? "text-foreground" : "text-muted-foreground",
              )}
            >
              {hint}
            </p>
            <Button type="submit" size="sm" disabled={!canSend}>
              <Icons.SendHorizontal aria-hidden className="rtl:-scale-x-100" />
              {note ? t("inbox.composer.addNote") : t("inbox.composer.send")}
            </Button>
          </div>
        </>
      )}
    </Container>
  );
}
