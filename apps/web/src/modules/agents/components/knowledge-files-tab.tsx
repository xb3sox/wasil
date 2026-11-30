"use client";

import { useRef, useState } from "react";

import { useTranslation } from "@workspace/i18n";
import { KNOWLEDGE_MAX_FILE_BYTES } from "@workspace/shared/constants";
import { cn } from "@workspace/ui";
import { Button } from "@workspace/ui-web/button";
import { Icons } from "@workspace/ui-web/icons";
import { Progress } from "@workspace/ui-web/progress";
import { Spinner } from "@workspace/ui-web/spinner";

import {
  formatBytes,
  KNOWLEDGE_FILE_ACCEPT,
  KNOWLEDGE_FILE_LABELS,
} from "../lib/knowledge";
import { summarize } from "../lib/upload-queue";

import type {
  RejectedFile,
  useKnowledgeUploads,
} from "../hooks/use-knowledge-uploads";
import type { UploadItem } from "../lib/upload-queue";

type Uploads = ReturnType<typeof useKnowledgeUploads>;

/** Files are accepted by drag and drop or by the picker; both feed one queue. */
export function KnowledgeFilesTab({ uploads }: { uploads: Uploads }) {
  const { t, i18n } = useTranslation("dashboard");
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [rejected, setRejected] = useState<RejectedFile[]>([]);
  const { items } = uploads;
  const size = formatBytes(KNOWLEDGE_MAX_FILE_BYTES, i18n.language);

  const accept = (list: FileList | null) => {
    if (!list || list.length === 0) return;
    setRejected(uploads.addFiles(Array.from(list)));
  };

  // The live region only changes when the counts do, so a progress tick
  // does not make the screen reader speak.
  const summary = summarize(items);
  const announcement =
    items.length > 0 ? t("agents.sources.files.announce", summary) : "";

  return (
    <div className="flex flex-col gap-4">
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          accept(event.dataTransfer.files);
        }}
        className={cn(
          "hover:bg-accent/50 focus-visible:outline-ring flex min-h-36 w-full cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed px-4 py-6 text-center transition-colors focus-visible:outline-2 focus-visible:outline-offset-2",
          dragging && "border-primary bg-primary/5",
        )}
      >
        <Icons.Upload aria-hidden className="text-muted-foreground size-6" />
        <span className="text-sm font-medium">
          {t("agents.sources.files.drop")}
        </span>
        <span className="text-muted-foreground text-xs">
          {t("agents.sources.files.hint", {
            types: KNOWLEDGE_FILE_LABELS.join(", "),
            size,
          })}
        </span>
      </button>
      <input
        ref={inputRef}
        type="file"
        multiple
        accept={KNOWLEDGE_FILE_ACCEPT}
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        data-testid="knowledge-file-input"
        onChange={(event) => {
          accept(event.target.files);
          // Picking the same file again must fire a change event.
          event.target.value = "";
        }}
      />

      {rejected.length > 0 && (
        <ul
          role="alert"
          className="border-destructive/20 bg-destructive/5 text-destructive flex flex-col gap-1 rounded-lg border px-4 py-3 text-sm"
        >
          {rejected.map((file, index) => (
            <li key={`${file.name}-${index}`}>
              <bdi dir="ltr">{file.name}</bdi>:{" "}
              {t(`agents.sources.files.rejected.${file.reason}`, {
                size,
                types: KNOWLEDGE_FILE_LABELS.join(", "),
              })}
            </li>
          ))}
        </ul>
      )}

      <div role="status" aria-live="polite" className="sr-only">
        {announcement}
      </div>

      {items.length > 0 && (
        <ul className="flex flex-col gap-2">
          {items.map((item) => (
            <FileRow
              key={item.id}
              item={item}
              locale={i18n.language}
              uploads={uploads}
            />
          ))}
        </ul>
      )}
      {items.some((item) => item.stage === "ready") && (
        <Button
          variant="ghost"
          size="sm"
          className="w-fit"
          onClick={uploads.clearFinished}
        >
          {t("agents.sources.files.clearFinished")}
        </Button>
      )}
    </div>
  );
}

function FileRow({
  item,
  locale,
  uploads,
}: {
  item: UploadItem;
  locale: string;
  uploads: Uploads;
}) {
  const { t } = useTranslation("dashboard");
  const stageLabel =
    item.stage === "uploading"
      ? t("agents.sources.files.stage.uploading", { percent: item.progress })
      : t(`agents.sources.files.stage.${item.stage}`);

  return (
    <li className="bg-card flex flex-col gap-2 rounded-lg border px-3 py-3 text-sm">
      <div className="flex items-start gap-3">
        <span className="mt-0.5 shrink-0">
          {item.stage === "uploading" || item.stage === "processing" ? (
            <Spinner aria-hidden className="text-primary" />
          ) : item.stage === "ready" ? (
            <Icons.CircleCheck aria-hidden className="text-success size-4" />
          ) : item.stage === "failed" ? (
            <Icons.TriangleAlert
              aria-hidden
              className="text-destructive size-4"
            />
          ) : (
            <Icons.FileText
              aria-hidden
              className="text-muted-foreground size-4"
            />
          )}
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <p className="truncate font-medium">
            <bdi dir="ltr">{item.name}</bdi>
          </p>
          <p className="text-muted-foreground text-xs">
            <bdi dir="ltr">{formatBytes(item.size, locale)}</bdi>
            {" · "}
            {stageLabel}
          </p>
        </div>
        <div className="flex shrink-0 gap-1">
          {(item.stage === "queued" || item.stage === "uploading") && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => uploads.cancel(item.id)}
            >
              {t("agents.sources.files.cancel")}
            </Button>
          )}
          {(item.stage === "failed" || item.stage === "canceled") && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => uploads.retry(item.id)}
            >
              {t("agents.sources.files.retry")}
            </Button>
          )}
          {(item.stage === "failed" ||
            item.stage === "canceled" ||
            item.stage === "ready") && (
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label={t("agents.sources.files.remove", { name: item.name })}
              onClick={() => uploads.remove(item.id)}
            >
              <Icons.X />
            </Button>
          )}
        </div>
      </div>
      {item.stage === "uploading" && (
        <Progress
          value={item.progress}
          aria-label={t("agents.sources.files.progressLabel", {
            name: item.name,
          })}
        />
      )}
      {item.stage === "failed" && item.error && (
        <div className="text-destructive text-xs">
          <p>{item.error.summary}</p>
          {item.error.detail && (
            <p className="text-muted-foreground mt-0.5 break-words" dir="auto">
              {item.error.detail}
            </p>
          )}
        </div>
      )}
    </li>
  );
}
