"use client";

import { useId, useState } from "react";

import { useTranslation } from "@workspace/i18n";
import { Button } from "@workspace/ui-web/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@workspace/ui-web/dialog";
import { Icons } from "@workspace/ui-web/icons";
import { Label } from "@workspace/ui-web/label";
import { Switch } from "@workspace/ui-web/switch";

import { useErrorMessage, useInboxMutations } from "../lib/use-inbox-mutations";

const FORMATS = ["json", "csv"] as const;

/** Downloads one conversation as JSON or CSV, optionally with internal notes. */
export function ExportDialog({
  organizationId,
  conversationId,
  open,
  onOpenChange,
}: {
  organizationId: string;
  conversationId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useTranslation("dashboard");
  const { exportConversation } = useInboxMutations(organizationId);
  const message = useErrorMessage();
  const [format, setFormat] = useState<(typeof FORMATS)[number]>("json");
  const [notes, setNotes] = useState(false);
  const formatName = useId();
  const notesId = useId();
  const notesHintId = useId();
  const errorId = useId();
  const { error, isPending } = exportConversation;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) exportConversation.reset();
        onOpenChange(next);
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("inbox.export.title")}</DialogTitle>
          <DialogDescription>{t("inbox.export.description")}</DialogDescription>
        </DialogHeader>
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            exportConversation.mutate(
              { organizationId, conversationId, format, notes },
              { onSuccess: () => onOpenChange(false) },
            );
          }}
        >
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 text-sm leading-none font-medium">
              {t("inbox.export.format")}
            </legend>
            {FORMATS.map((value) => (
              <label key={value} className="flex items-center gap-2 text-sm">
                <input
                  type="radio"
                  name={formatName}
                  value={value}
                  checked={format === value}
                  onChange={() => setFormat(value)}
                  className="accent-primary size-4"
                />
                {t(`inbox.export.${value}`)}
              </label>
            ))}
          </fieldset>
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-3">
              <Label htmlFor={notesId}>{t("inbox.export.notes")}</Label>
              <Switch
                id={notesId}
                size="sm"
                checked={notes}
                onCheckedChange={setNotes}
                aria-describedby={notesHintId}
              />
            </div>
            <p id={notesHintId} className="text-muted-foreground text-xs">
              {t("inbox.export.notesHint")}
            </p>
          </div>
          {error ? (
            <p id={errorId} role="alert" className="text-destructive text-sm">
              {message(error)}
            </p>
          ) : null}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
            >
              {t("inbox.cancel")}
            </Button>
            <Button type="submit" disabled={isPending}>
              <Icons.Download aria-hidden />
              {isPending
                ? t("inbox.export.preparing")
                : t("inbox.export.download")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
