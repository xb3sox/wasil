"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import * as z from "zod";

import { handle } from "@workspace/api/utils";
import { useTranslation } from "@workspace/i18n";
import { Button } from "@workspace/ui-web/button";
import { Field, FieldLabel } from "@workspace/ui-web/field";
import { Icons } from "@workspace/ui-web/icons";
import { Spinner } from "@workspace/ui-web/spinner";
import { Textarea } from "@workspace/ui-web/textarea";
import { toast } from "@workspace/ui-web/toast";

import { api } from "~/lib/api/client";

const resultsSchema = z.object({
  results: z.array(
    z.object({
      url: z.string(),
      token: z.string().nullable(),
      error: z.string().nullable(),
    }),
  ),
});

/** Sales mode (issue #580): one store URL per line, one demo each. */
export function SalesDemoForm({ max }: { readonly max: number }) {
  const { t, i18n } = useTranslation(["common", "admin"]);
  const router = useRouter();
  const [urls, setUrls] = useState("");
  const [isPending, startTransition] = useTransition();

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const list = urls
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .slice(0, max);
    if (list.length === 0) return;
    startTransition(async () => {
      try {
        const { results } = await handle(api.admin.demo.$post, {
          schema: resultsSchema,
        })({
          json: { urls: list, locale: i18n.language === "en" ? "en" : "ar" },
        });
        const failed = results.filter((result) => result.error).length;
        toast.add({
          title: t("admin:demo.form.done", {
            created: results.length - failed,
            failed,
          }),
          type: failed > 0 ? "error" : "success",
        });
        setUrls(
          results
            .filter((result) => result.error)
            .map((result) => result.url)
            .join("\n"),
        );
        router.refresh();
      } catch {
        toast.add({ title: t("common:error.general"), type: "error" });
      }
    });
  };

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-3">
      <Field>
        <FieldLabel htmlFor="demo-sales-urls">
          {t("admin:demo.form.urls", { max })}
        </FieldLabel>
        <Textarea
          id="demo-sales-urls"
          dir="ltr"
          rows={5}
          value={urls}
          onChange={(event) => setUrls(event.target.value)}
          placeholder="mystore.com"
          disabled={isPending}
        />
      </Field>
      <Button
        type="submit"
        className="self-start"
        disabled={isPending || !urls.trim()}
      >
        {isPending ? <Spinner /> : <Icons.Bot aria-hidden />}
        {t("admin:demo.form.submit")}
      </Button>
    </form>
  );
}
