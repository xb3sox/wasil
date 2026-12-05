"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { useTranslation } from "@workspace/i18n";
import { Alert, AlertDescription } from "@workspace/ui-web/alert";
import { Button } from "@workspace/ui-web/button";
import { Field, FieldError, FieldLabel } from "@workspace/ui-web/field";
import { Icons } from "@workspace/ui-web/icons";
import { Input } from "@workspace/ui-web/input";
import { Skeleton } from "@workspace/ui-web/skeleton";
import { Spinner } from "@workspace/ui-web/spinner";
import { toast } from "@workspace/ui-web/toast";

import { useApiErrorText } from "../../hooks/use-api-error-text";
import { createSecret, secretsKey } from "../lib/actions-api";

import type { VaultSecret } from "../lib/actions-api";

const SECRET_NAME = /^[A-Z][A-Z0-9_]{1,63}$/;

/**
 * Workspace API keys, encrypted at rest by the API's secrets vault. Only names
 * come back; actions reference a key by name and it is injected at call time.
 */
export function VaultSecrets({
  orgId,
  secrets,
  isLoading,
}: {
  orgId: string;
  secrets: VaultSecret[];
  isLoading: boolean;
}) {
  const { t } = useTranslation("dashboard");
  const queryClient = useQueryClient();
  const errorText = useApiErrorText();
  const [name, setName] = useState("");
  const [value, setValue] = useState("");
  const [errors, setErrors] = useState<{ name?: boolean; value?: boolean }>({});

  const add = useMutation({
    mutationFn: () => createSecret(orgId, name.trim(), value),
    onSuccess: async () => {
      toast.add({ title: t("agents.actions.secrets.added"), type: "success" });
      setName("");
      setValue("");
      await queryClient.invalidateQueries({ queryKey: secretsKey(orgId) });
    },
  });

  const submit = () => {
    const next = {
      name: !SECRET_NAME.test(name.trim()),
      value: value.length < 8 || /[\r\n\0]/.test(value),
    };
    setErrors(next);
    if (next.name || next.value) return;
    add.mutate();
  };

  return (
    <section
      aria-labelledby="vault-secrets-title"
      className="flex flex-col gap-3"
    >
      <div className="flex flex-col gap-1">
        <h2 id="vault-secrets-title" className="text-lg font-semibold">
          {t("agents.actions.secrets.title")}
        </h2>
        <p className="text-muted-foreground text-sm">
          {t("agents.actions.secrets.description")}
        </p>
      </div>

      {isLoading ? (
        <Skeleton className="h-10 w-full" />
      ) : secrets.length > 0 ? (
        <ul className="flex flex-wrap gap-2">
          {secrets.map((secret) => (
            <li
              key={secret.id}
              dir="ltr"
              className="bg-card flex items-center gap-1.5 rounded-md border px-2.5 py-1 font-mono text-xs"
            >
              <Icons.Key aria-hidden className="size-3.5" />
              {secret.name}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-muted-foreground text-sm">
          {t("agents.actions.secrets.empty")}
        </p>
      )}

      <form
        noValidate
        className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-start"
        onSubmit={(event) => {
          event.preventDefault();
          if (!add.isPending) submit();
        }}
      >
        <Field data-invalid={!!errors.name}>
          <FieldLabel htmlFor="secret-name">
            {t("agents.actions.secrets.nameLabel")}
          </FieldLabel>
          <Input
            id="secret-name"
            dir="ltr"
            autoComplete="off"
            value={name}
            placeholder="CRM_API_KEY"
            aria-invalid={!!errors.name}
            onChange={(event) => setName(event.target.value.toUpperCase())}
          />
          {errors.name && (
            <FieldError>{t("agents.actions.secrets.nameError")}</FieldError>
          )}
        </Field>
        <Field data-invalid={!!errors.value}>
          <FieldLabel htmlFor="secret-value">
            {t("agents.actions.secrets.valueLabel")}
          </FieldLabel>
          <Input
            id="secret-value"
            type="password"
            dir="ltr"
            autoComplete="off"
            value={value}
            aria-invalid={!!errors.value}
            onChange={(event) => setValue(event.target.value)}
          />
          {errors.value && (
            <FieldError>{t("agents.actions.secrets.valueError")}</FieldError>
          )}
        </Field>
        <Button
          type="submit"
          variant="outline"
          className="sm:mt-6"
          disabled={add.isPending}
        >
          {add.isPending ? <Spinner aria-hidden /> : <Icons.Lock />}
          {t("agents.actions.secrets.add")}
        </Button>
      </form>
      {add.isError && (
        <Alert variant="destructive">
          <Icons.TriangleAlert />
          <AlertDescription>{errorText(add.error)}</AlertDescription>
        </Alert>
      )}
    </section>
  );
}
