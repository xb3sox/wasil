"use client";

import { useState } from "react";

import { useTranslation } from "@workspace/i18n";
import { Alert, AlertDescription, AlertTitle } from "@workspace/ui-web/alert";
import { Button } from "@workspace/ui-web/button";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@workspace/ui-web/field";
import { Icons } from "@workspace/ui-web/icons";
import { Input } from "@workspace/ui-web/input";
import { Spinner } from "@workspace/ui-web/spinner";

import { normalizeWebsiteUrl } from "../lib/create-flow";
import { findDuplicateWebsite, isolate } from "../lib/knowledge";

import type { useWebsiteReader } from "../hooks/use-website-reader";
import type { KnowledgeSource } from "../lib/knowledge-api";

type Reader = ReturnType<typeof useWebsiteReader>;

/** Reads a public website with the same crawler the create flow uses. */
export function KnowledgeWebsiteTab({
  sources,
  reader,
}: {
  sources: readonly KnowledgeSource[];
  reader: Reader;
}) {
  const { t } = useTranslation("dashboard");
  const [value, setValue] = useState("");
  const [fieldError, setFieldError] = useState<string | null>(null);
  const { crawl } = reader;
  const busy = crawl.status === "queued" || crawl.status === "reading";
  const host = reader.url ? isolate(new URL(reader.url).hostname) : "";

  const submit = () => {
    const check = normalizeWebsiteUrl(value);
    if (!check.ok) {
      setFieldError(t(`agents.sources.website.urlError.${check.reason}`));
      return;
    }
    // The crawl API adds a new source every time, so the same site twice
    // would be two copies of the same pages.
    if (findDuplicateWebsite(sources, check.url)) {
      setFieldError(
        t("agents.sources.website.duplicate", {
          host: isolate(check.hostname),
        }),
      );
      return;
    }
    setFieldError(null);
    void reader.read(check.url);
  };

  return (
    <div className="flex flex-col gap-4">
      <form
        noValidate
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          if (!busy) submit();
        }}
      >
        <Field data-invalid={!!fieldError}>
          <FieldLabel htmlFor="source-website">
            {t("agents.sources.website.label")}
          </FieldLabel>
          <Input
            id="source-website"
            name="website"
            type="text"
            inputMode="url"
            autoComplete="url"
            autoCapitalize="none"
            spellCheck={false}
            dir="ltr"
            disabled={busy}
            placeholder={t("agents.sources.website.placeholder")}
            value={value}
            aria-invalid={!!fieldError}
            aria-describedby={
              fieldError ? "source-website-error" : "source-website-hint"
            }
            onChange={(event) => {
              setValue(event.target.value);
              if (fieldError) setFieldError(null);
            }}
          />
          <FieldDescription id="source-website-hint">
            {t("agents.sources.website.hint")}
          </FieldDescription>
          {fieldError && (
            <FieldError id="source-website-error">{fieldError}</FieldError>
          )}
        </Field>
        <Button type="submit" disabled={busy} className="w-full sm:w-fit">
          <Icons.Globe2 />
          {t("agents.sources.website.submit")}
        </Button>
      </form>

      <div role="status" aria-live="polite">
        {busy && (
          <div className="bg-card flex items-start gap-3 rounded-lg border px-4 py-3 text-sm">
            <Spinner aria-hidden className="text-primary mt-0.5 shrink-0" />
            <div className="flex min-w-0 flex-col gap-1">
              <p className="font-medium break-words">
                {t("agents.sources.website.reading", { host })}
              </p>
              <p className="text-muted-foreground">
                {crawl.status === "reading" && crawl.slow
                  ? t("agents.sources.website.slowBody")
                  : t("agents.sources.website.readingBody")}
              </p>
            </div>
          </div>
        )}
        {crawl.status === "done" && (
          <Alert variant="success">
            <Icons.CircleCheck />
            <AlertTitle className="line-clamp-none">
              {t("agents.sources.website.done", {
                host,
                pages: crawl.pagesCount,
              })}
            </AlertTitle>
            <AlertDescription>
              <p>
                {crawl.skippedCount > 0
                  ? t("agents.sources.website.skipped", {
                      count: crawl.skippedCount,
                    })
                  : t("agents.sources.website.doneBody")}
              </p>
              <Button
                size="sm"
                variant="outline"
                className="mt-2"
                onClick={() => {
                  reader.reset();
                  setValue("");
                }}
              >
                {t("agents.sources.website.another")}
              </Button>
            </AlertDescription>
          </Alert>
        )}
        {crawl.status === "failed" && (
          <Alert variant="destructive">
            <Icons.TriangleAlert />
            <AlertTitle className="line-clamp-none">
              {t("agents.sources.website.failed", { host })}
            </AlertTitle>
            <AlertDescription>
              <p>{crawl.reason}</p>
              {reader.url && (
                <Button
                  size="sm"
                  variant="outline"
                  className="mt-2"
                  onClick={() => reader.url && void reader.read(reader.url)}
                >
                  {t("agents.sources.website.retry")}
                </Button>
              )}
            </AlertDescription>
          </Alert>
        )}
      </div>
    </div>
  );
}
