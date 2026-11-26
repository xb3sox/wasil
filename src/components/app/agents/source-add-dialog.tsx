"use client";
// AddSourceDialog — extracted from source-manager.tsx (ISSUE-087 mechanical split).
import * as React from "react";
import { useI18n } from "@/lib/i18n";
import { fmtNumber } from "@/lib/format";
import { isValidHttpUrl } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Spinner } from "@/components/shared/ui-bits";
import { FileUp } from "lucide-react";

// ARCH-01 note resolved: the FILE tab is back — /api/knowledge/upload now
// exists (ISSUE-015) with server-side limits + object storage behind env.
export type AddKind = "url" | "text" | "faq" | "file";

// Server zod cap for text sources (mirrored for the live counter).
const TEXT_MAX = 400_000;
// Client-side mirrors of the server limits (src/lib/server/extract.ts) — UX
// only; the route re-validates authoritatively.
const FILE_MAX = 10 * 1024 * 1024;
const FILE_EXTS = ["txt", "md", "pdf", "docx"];

/** Add-source dialog — one Dialog, dynamic body per kind (URL / TEXT / FAQ / FILE). */
export function AddSourceDialog({
  kind,
  onClose,
  onUrl,
  urlBusy,
  onText,
  textBusy,
  onFaq,
  faqBusy,
  onFile,
  fileBusy,
}: {
  kind: AddKind | null;
  onClose: () => void;
  onUrl: (url: string, crawl: boolean) => void;
  urlBusy: boolean;
  onText: (title: string, text: string) => void;
  textBusy: boolean;
  onFaq: (question: string, answer: string) => void;
  faqBusy: boolean;
  onFile: (file: File) => void;
  fileBusy: boolean;
}) {
  const { t, lang } = useI18n();
  const [url, setUrl] = React.useState("");
  // Soft URL validation — the inline error and disabled submit only kick in
  // after the first submit attempt, but an invalid URL is never submitted.
  const [urlTouched, setUrlTouched] = React.useState(false);
  const [crawl, setCrawl] = React.useState(false);
  const [title, setTitle] = React.useState("");
  const [text, setText] = React.useState("");
  const [question, setQuestion] = React.useState("");
  const [answer, setAnswer] = React.useState("");
  const [file, setFile] = React.useState<File | null>(null);
  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const fileExt = file ? (file.name.toLowerCase().split(".").pop() ?? "") : "";
  const fileTooLarge = !!file && file.size > FILE_MAX;
  const fileUnsupported = !!file && !FILE_EXTS.includes(fileExt);
  const fileError = fileTooLarge ? t("agents.smFileTooLarge") : fileUnsupported ? t("agents.smFileUnsupported") : null;

  const normalizeUrl = (raw: string) => (/^[a-zA-Z][a-zA-Z\d+.-]*:\/\//.test(raw) ? raw : `https://${raw}`);
  const urlValid = isValidHttpUrl(normalizeUrl(url.trim()));
  const showUrlError = urlTouched && !urlValid;

  React.useEffect(() => {
    if (kind) {
      setUrl("");
      setUrlTouched(false);
      setCrawl(false);
      setTitle("");
      setText("");
      setQuestion("");
      setAnswer("");
      setFile(null);
    }
  }, [kind]);

  const busy = kind === "url" ? urlBusy : kind === "text" ? textBusy : kind === "faq" ? faqBusy : fileBusy;
  const titleKey =
    kind === "url" ? "agents.smDialogTitleUrl" : kind === "text" ? "agents.smDialogTitleText" : kind === "faq" ? "agents.smDialogTitleFaq" : "agents.smDialogTitleFile";
  // Real per-kind description — one generic sr-only line fit none of the bodies.
  const descKey =
    kind === "url" ? "agents.smAddDescUrl" : kind === "text" ? "agents.smAddDescText" : kind === "faq" ? "agents.smAddDescFaq" : "agents.smAddDescFile";

  const submit = () => {
    if (!kind) return;
    if (kind === "url") {
      const u = normalizeUrl(url.trim());
      // Auto-prepend https:// for protocol-less input — parity with the wizard.
      if (!isValidHttpUrl(u)) {
        setUrlTouched(true); // first failed attempt — inline error, submit disabled until fixed
        return;
      }
      onUrl(u, crawl);
      return;
    }
    if (kind === "text") {
      if (!title.trim() || !text.trim()) return;
      onText(title.trim(), text.trim());
      return;
    }
    if (kind === "file") {
      if (!file || fileError) return;
      onFile(file);
      return;
    }
    if (!question.trim() || !answer.trim()) return;
    onFaq(question.trim(), answer.trim());
  };

  return (
    <Dialog open={!!kind} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t(titleKey)}</DialogTitle>
          <DialogDescription>{kind ? t(descKey) : ""}</DialogDescription>
        </DialogHeader>

        {/* Form so Enter submits from any field — the plain submit button
            ignored it (audit r5, parity with the wizard + inbox composer). */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
          className="flex flex-col gap-4"
        >

        {kind === "url" ? (
          <div className="flex flex-col gap-3">
            <div className="flex flex-col gap-2">
              <Label htmlFor="sm-url">{t("agents.knUrlLabel")}</Label>
              <Input
                id="sm-url"
                dir="ltr"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder={t("agents.knUrlPh")}
                aria-invalid={showUrlError}
                aria-describedby={showUrlError ? "sm-url-error" : undefined}
              />
              {showUrlError ? (
                <p id="sm-url-error" className="text-xs text-destructive" role="alert">{t("agents.urlInvalid")}</p>
              ) : (
                <p className="text-xs text-muted-foreground">{t("agents.smUrlNote")}</p>
              )}
            </div>
            <label
              htmlFor="sm-url-crawl"
              className="flex cursor-pointer items-start gap-2.5 rounded-lg border bg-muted/30 p-3 transition-colors hover:bg-muted/50"
            >
              <Checkbox id="sm-url-crawl" checked={crawl} onCheckedChange={(v) => setCrawl(v === true)} disabled={busy} className="mt-0.5" />
              <span className="min-w-0 flex flex-col gap-0.5">
                <span className="block text-sm font-medium leading-snug">{t("crawler.crawlOption")}</span>
                <span className="block text-xs text-muted-foreground leading-snug">{t("crawler.crawlHint")}</span>
              </span>
            </label>
          </div>
        ) : null}

        {kind === "text" ? (
          <div className="flex flex-col gap-3">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="sm-text-title">{t("agents.knTextTitle")}</Label>
              <Input id="sm-text-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t("agents.knTextTitlePh")} maxLength={200} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="sm-text-body">{t("agents.knTextContent")}</Label>
              <Textarea id="sm-text-body" rows={6} value={text} onChange={(e) => setText(e.target.value)} placeholder={t("agents.knTextContentPh")} className="scroll-slim" />
              {/* Live char counter against the server cap. */}
              <span aria-live="polite" className="self-end text-2xs tabular-nums text-muted-foreground">
                {fmtNumber(text.length, lang)} / {fmtNumber(TEXT_MAX, lang)}
              </span>
            </div>
          </div>
        ) : null}

        {kind === "faq" ? (
          <div className="flex flex-col gap-3">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="sm-faq-q">{t("agents.knFaqQ")}</Label>
              <Input id="sm-faq-q" value={question} onChange={(e) => setQuestion(e.target.value)} placeholder={t("agents.knFaqQPh")} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="sm-faq-a">{t("agents.knFaqA")}</Label>
              <Textarea id="sm-faq-a" rows={4} value={answer} onChange={(e) => setAnswer(e.target.value)} placeholder={t("agents.knFaqAPh")} className="scroll-slim" />
            </div>
          </div>
        ) : null}

        {kind === "file" ? (
          <div className="flex flex-col gap-3">
            <Label htmlFor="sm-file-input">{t("agents.knFileLabel")}</Label>
            <input
              ref={fileInputRef}
              id="sm-file-input"
              type="file"
              accept=".txt,.md,.pdf,.docx"
              className="sr-only"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border border-dashed p-6 text-center transition-colors hover:bg-muted/40"
              aria-describedby="sm-file-hint"
            >
              <FileUp className="size-5 text-muted-foreground" aria-hidden />
              {file ? (
                <span className="max-w-full truncate text-sm font-medium" dir="ltr">{file.name}</span>
              ) : (
                <span className="text-sm text-muted-foreground">{t("agents.smFilePick")}</span>
              )}
              {file ? (
                <span className="text-xs tabular-nums text-muted-foreground">{fmtNumber(Math.ceil(file.size / 1024), lang)} KB</span>
              ) : null}
            </button>
            {fileError ? (
              <p className="text-xs text-destructive" role="alert">{fileError}</p>
            ) : (
              <p id="sm-file-hint" className="text-xs text-muted-foreground">{t("agents.smFileHint")}</p>
            )}
          </div>
        ) : null}

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button
            type="submit"
            disabled={
              busy ||
              (kind === "url"
                ? showUrlError || url.trim().length < 4
                : kind === "text"
                  ? !title.trim() || !text.trim()
                  : kind === "file"
                    ? !file || !!fileError
                    : !question.trim() || !answer.trim())
            }
          >
            {busy ? <Spinner /> : null}
            {t("common.add")}
          </Button>
        </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
