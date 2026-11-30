"use client";

import { useRef, useState } from "react";

import { useTranslation } from "@workspace/i18n";
import { Button } from "@workspace/ui-web/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@workspace/ui-web/card";
import { Field, FieldError, FieldLabel } from "@workspace/ui-web/field";
import { Input } from "@workspace/ui-web/input";

import { PRE_CHAT_INPUT, PRE_CHAT_KEYS } from "../lib/pre-chat";

import type {
  PreChatErrors,
  PreChatField,
  PreChatKey,
  PreChatValues,
} from "../lib/pre-chat";

/** The visitor's details before the first message (only enabled fields). */
export function HostedPreChatForm({
  fields,
  initial,
  serverErrors,
  privacyHref,
  onSubmit,
}: {
  fields: PreChatField[];
  initial: PreChatValues;
  serverErrors: PreChatErrors;
  privacyHref: string;
  /**
   * Resolves with errors to show (empty: the fields changed, stay on the
   * form), or null once the chat can start.
   */
  onSubmit: (values: PreChatValues) => Promise<PreChatErrors | null>;
}) {
  const { t } = useTranslation("dashboard");
  const [values, setValues] = useState<PreChatValues>(initial);
  const [errors, setErrors] = useState<PreChatErrors>(serverErrors);
  const refs = useRef<Partial<Record<PreChatKey, HTMLInputElement | null>>>({});

  const [isPending, setIsPending] = useState(false);
  // Counts edits, so a slow submit never marks what was typed since.
  const edits = useRef(0);

  const showErrors = (found: PreChatErrors) => {
    setErrors(found);
    const first = PRE_CHAT_KEYS.find((key) => found[key]);
    // After the render that may change the fields; none: the first field.
    requestAnimationFrame(() => {
      const target = first ?? PRE_CHAT_KEYS.find((key) => refs.current[key]);
      if (target) refs.current[target]?.focus();
    });
    return !!first;
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    // The parent validates against the owner's current fields (re-read).
    if (isPending) return;
    setIsPending(true);
    const editsAtSubmit = edits.current;
    try {
      const found = await onSubmit(values);
      // Typed meanwhile: these errors describe old values, so skip them.
      if (found && edits.current === editsAtSubmit) showErrors(found);
    } finally {
      setIsPending(false);
    }
  };

  return (
    <Card className="mx-auto w-full max-w-md">
      <CardHeader>
        <CardTitle>{t("agents.preChat.visitorTitle")}</CardTitle>
        <CardDescription>
          {t("agents.preChat.visitorDescription")}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form
          noValidate
          onSubmit={(event) => void submit(event)}
          className="flex flex-col gap-4"
        >
          {fields.map(({ key, required }) => {
            const id = `hosted-prechat-${key}`;
            const errorId = `${id}-error`;
            const error = errors[key];
            const input = PRE_CHAT_INPUT[key];
            return (
              <Field key={key} data-invalid={!!error}>
                <FieldLabel htmlFor={id}>
                  {t(`agents.preChat.fields.${key}`)}
                  {!required && (
                    <span className="text-muted-foreground font-normal">
                      {t("agents.preChat.optional")}
                    </span>
                  )}
                </FieldLabel>
                <Input
                  ref={(el) => {
                    refs.current[key] = el;
                  }}
                  id={id}
                  type={input.type}
                  inputMode={input.inputMode}
                  autoComplete={input.autoComplete}
                  dir={key === "name" ? "auto" : "ltr"}
                  maxLength={input.maxLength}
                  required={required}
                  // What is checked is what was typed.
                  readOnly={isPending}
                  aria-required={required}
                  aria-invalid={!!error}
                  aria-describedby={error ? errorId : undefined}
                  value={values[key] ?? ""}
                  onChange={(e) => {
                    const next = e.target.value;
                    edits.current += 1;
                    setValues((prev) => ({ ...prev, [key]: next }));
                    if (error)
                      setErrors((prev) => ({ ...prev, [key]: undefined }));
                  }}
                />
                {error && (
                  <FieldError id={errorId}>
                    {t(`agents.preChat.errors.${key}.${error}`)}
                  </FieldError>
                )}
              </Field>
            );
          })}
          <p className="text-muted-foreground text-xs">
            {t("agents.preChat.consent")}{" "}
            <a
              href={privacyHref}
              target="_blank"
              rel="noopener noreferrer"
              className="text-primary underline underline-offset-2"
            >
              {t("agents.preChat.privacyLink")}
            </a>
          </p>
          <Button type="submit" disabled={isPending}>
            {t("agents.preChat.start")}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
