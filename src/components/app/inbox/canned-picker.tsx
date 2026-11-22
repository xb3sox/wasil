"use client";
// ISSUE-127 C2 — canned-response picker for the inbox composer.
// Self-contained: owns its create dialog and the popover chrome; the composer
// only supplies `onInsert` (caret insertion stays with the textarea owner).
// Pattern: kit Popover + Command (assistant-ui slash-command style — filter-
// as-you-type, arrows + Enter, Escape closes). P23: the list query is exported
// as useCannedResponses() so the slash menu + quick-reply chips in the chat
// pane render the same org-scoped list without a second cache key.

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, errorMessage, type CannedResponseDTO } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { toast } from "sonner";
import { AlertTriangle, Bookmark, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, CommandShortcut,
} from "@/components/ui/command";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Spinner } from "@/components/shared/ui-bits";

/** P23 — org-scoped saved replies, shared by the picker, the composer slash
 *  menu and the quick-reply chips. One GET per composer mount (staleTime-
 *  cached); invalidations refresh it after create. `enabled` lets the slash
 *  menu's host skip the fetch while no composer can render (VIEWER /
 *  RESOLVED) — same cache key, so any enabled consumer warms it for all. */
export function useCannedResponses(enabled = true) {
  return useQuery({
    queryKey: ["canned-responses"],
    queryFn: () => api.cannedResponses.list(),
    staleTime: 60_000,
    enabled,
  });
}

export function CannedPicker({ onInsert }: { onInsert: (body: string) => void }) {
  const { t } = useI18n();
  const [open, setOpen] = React.useState(false);
  const [createOpen, setCreateOpen] = React.useState(false);

  const cannedQ = useCannedResponses();
  const items = React.useMemo(() => cannedQ.data?.cannedResponses ?? [], [cannedQ.data]);

  const insert = (c: CannedResponseDTO) => {
    setOpen(false);
    onInsert(c.body);
  };

  return (
    <>
      <Popover open={open} onOpenChange={setOpen}>
        {/* Tooltip + Popover both anchor the same ghost button (Radix Slot
            composition — the pattern the AI-suggest button uses for its
            tooltip hint). */}
        <Tooltip>
          <TooltipTrigger asChild>
            <PopoverTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="size-11 text-muted-foreground hover:text-primary focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:size-9"
                aria-label={t("inbox.cannedAria")}
              >
                <Bookmark aria-hidden />
              </Button>
            </PopoverTrigger>
          </TooltipTrigger>
          {/* P23: the tooltip teaches the "/" fast path — the button stays as
              the CRUD entry + pointer affordance for the same list. */}
          <TooltipContent>{t("inbox.cannedAria")} · {t("inbox.slashHint")}</TooltipContent>
        </Tooltip>
        <PopoverContent align="end" aria-label={t("inbox.cannedTitle")} className="w-80 p-0">
          {cannedQ.isLoading ? (
            /* Shaped skeletons mirror the real rows: title + preview line. */
            <div className="flex flex-col gap-1 p-2" aria-hidden>
              {Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className="flex flex-col gap-1.5 px-2 py-2">
                  <Skeleton className="h-3.5 w-1/2" />
                  <Skeleton className="h-3 w-full" />
                </div>
              ))}
            </div>
          ) : cannedQ.isError ? (
            <div
              className="flex items-center justify-between gap-2 p-3 text-sm text-destructive"
              role="alert"
            >
              <span className="flex min-w-0 items-center gap-1.5">
                <AlertTriangle className="size-4 shrink-0" aria-hidden />
                {errorMessage(cannedQ.error)}
              </span>
              <Button size="sm" variant="outline" onClick={() => void cannedQ.refetch()}>
                {t("common.retry")}
              </Button>
            </div>
          ) : items.length === 0 ? (
            /* Empty org kit: hint + create affordance (title/body dialog). */
            <div className="flex flex-col gap-3 p-3">
              <p className="text-sm font-semibold">{t("inbox.cannedTitle")}</p>
              <p className="text-xs text-muted-foreground">
                {t("inbox.cannedNone")} — {t("inbox.cannedNoneHint")}
              </p>
              <Button
                size="sm"
                variant="outline"
                className="min-h-11 sm:min-h-8"
                onClick={() => {
                  setOpen(false);
                  setCreateOpen(true);
                }}
              >
                <Plus aria-hidden />
                {t("inbox.cannedCreate")}
              </Button>
            </div>
          ) : (
            <Command>
              <CommandInput placeholder={t("inbox.cannedSearchPh")} />
              <CommandList className="max-h-64">
                <CommandEmpty>{t("inbox.cannedEmpty")}</CommandEmpty>
                <CommandGroup>
                  {items.map((c) => (
                    <CommandItem
                      key={c.id}
                      /* Filter matches title AND body — the owner remembers
                         either. */
                      value={`${c.title} ${c.body}`}
                      onSelect={() => insert(c)}
                      className="items-start"
                    >
                      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <span className="truncate font-medium" dir="auto">
                          {c.title}
                        </span>
                        <span className="truncate text-xs text-muted-foreground" dir="auto">
                          {c.body}
                        </span>
                      </div>
                      {/* The shortcut slot doubles as the insert affordance and
                          hides cmdk's trailing check icon (kit rule). */}
                      <CommandShortcut className="tracking-normal">
                        {t("inbox.cannedInsert")}
                      </CommandShortcut>
                    </CommandItem>
                  ))}
                </CommandGroup>
              </CommandList>
              <div className="border-t px-3 py-2 text-3xs text-muted-foreground">
                {t("inbox.cannedKbdHint")}
              </div>
            </Command>
          )}
        </PopoverContent>
      </Popover>
      {/* Create dialog lives OUTSIDE the popover content — closing the
          popover (which opens this) must not unmount it. */}
      <CannedCreateDialog open={createOpen} onOpenChange={setCreateOpen} />
    </>
  );
}

/** Two-field create form (Field grammar, D24) — POSTs and invalidates the
 *  picker list. Rendered from the picker's empty state. */
function CannedCreateDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const [title, setTitle] = React.useState("");
  const [body, setBody] = React.useState("");
  const [errors, setErrors] = React.useState<{ title?: string; body?: string }>({});
  const titleRef = React.useRef<HTMLInputElement>(null);

  const closeWithReset = (o: boolean) => {
    // Cancelling discards the draft — reopening must not resurrect it.
    if (!o) {
      setTitle("");
      setBody("");
      setErrors({});
    }
    onOpenChange(o);
  };

  const createMut = useMutation({
    mutationFn: () => api.cannedResponses.create({ title: title.trim(), body: body.trim() }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["canned-responses"] });
      toast.success(t("inbox.cannedToastCreated"));
      closeWithReset(false);
    },
    onError: (err) => toast.error(t("common.error"), { description: errorMessage(err) }),
  });

  return (
    <Dialog open={open} onOpenChange={closeWithReset}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("inbox.cannedCreateTitle")}</DialogTitle>
          <DialogDescription>{t("inbox.cannedCreateDesc")}</DialogDescription>
        </DialogHeader>
        {/* Form so Enter in the title submits; noValidate keeps the native
            bubble from racing the inline FieldErrors. */}
        <form
          noValidate
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (createMut.isPending) return;
            const next: typeof errors = {};
            if (!title.trim()) next.title = t("inbox.cannedTitleRequired");
            if (!body.trim()) next.body = t("inbox.cannedBodyRequired");
            setErrors(next);
            if (next.title || next.body) return;
            createMut.mutate();
          }}
        >
          <FieldGroup className="gap-3">
            <Field data-invalid={!!errors.title}>
              <FieldLabel htmlFor="canned-title">{t("inbox.cannedTitleField")}</FieldLabel>
              <Input
                ref={titleRef}
                id="canned-title"
                value={title}
                maxLength={80}
                onChange={(e) => {
                  setTitle(e.target.value);
                  if (errors.title) setErrors((p) => ({ ...p, title: undefined }));
                }}
                placeholder={t("inbox.cannedTitlePh")}
                aria-invalid={!!errors.title}
                aria-describedby={errors.title ? "canned-title-error" : undefined}
              />
              {errors.title ? <FieldError id="canned-title-error">{errors.title}</FieldError> : null}
            </Field>
            <Field data-invalid={!!errors.body}>
              <FieldLabel htmlFor="canned-body">{t("inbox.cannedBodyField")}</FieldLabel>
              <Textarea
                id="canned-body"
                value={body}
                maxLength={2000}
                rows={4}
                dir="auto"
                onChange={(e) => {
                  setBody(e.target.value);
                  if (errors.body) setErrors((p) => ({ ...p, body: undefined }));
                }}
                placeholder={t("inbox.cannedBodyPh")}
                aria-invalid={!!errors.body}
                aria-describedby={errors.body ? "canned-body-error" : undefined}
              />
              {errors.body ? <FieldError id="canned-body-error">{errors.body}</FieldError> : null}
            </Field>
          </FieldGroup>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => closeWithReset(false)}>
              {t("common.cancel")}
            </Button>
            <Button type="submit" disabled={createMut.isPending}>
              {createMut.isPending ? <Spinner className="size-4" /> : <Plus aria-hidden />}
              {t("common.create")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
