"use client";
// KnowledgeStep — extracted from agent-wizard.tsx (ISSUE-087 mechanical split).
// Step 3 — quick-add knowledge tabs (text / url / faq) + pending list.
import * as React from "react";
import { useI18n } from "@/lib/i18n";
import { fmtNumber } from "@/lib/format";
import { isValidHttpUrl } from "@/lib/utils";
import type { PendingSource } from "./wizard-shared";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/shared/ui-bits";
import { BookOpen, CircleAlert, Link as LinkIcon, FileType2, MessageSquareQuote, X } from "lucide-react";

export function KnowledgeStep({
  pending,
  onAdd,
  onRemove,
}: {
  pending: PendingSource[];
  onAdd: (s: Omit<PendingSource, "key">) => void;
  onRemove: (key: string) => void;
}) {
  const { t, lang } = useI18n();
  const [tab, setTab] = React.useState("text");
  const [title, setTitle] = React.useState("");
  const [text, setText] = React.useState("");
  const [url, setUrl] = React.useState("");
  const [question, setQuestion] = React.useState("");
  const [answer, setAnswer] = React.useState("");
  const [err, setErr] = React.useState<string | null>(null);

  // Per-tab pending counts — badges inside the tab triggers.
  const countText = pending.filter((s) => s.kind === "TEXT").length;
  const countUrl = pending.filter((s) => s.kind === "URL").length;
  const countFaq = pending.filter((s) => s.kind === "FAQ").length;

  const add = () => {
    setErr(null);
    if (tab === "text") {
      if (!title.trim() || !text.trim()) {
        setErr(t("agents.knTextRequired"));
        return;
      }
      onAdd({ kind: "TEXT", title: title.trim(), text: text.trim() });
      setTitle("");
      setText("");
      return;
    }
    if (tab === "url") {
      const raw = url.trim();
      // Auto-prepend https:// for protocol-less input ("example.com") — the
      // server requires an absolute URL, so the old loose check only moved
      // the failure to a late server error.
      const u = /^[a-zA-Z][a-zA-Z\d+.-]*:\/\//.test(raw) ? raw : `https://${raw}`;
      if (!isValidHttpUrl(u)) {
        setErr(t("agents.knUrlRequired"));
        return;
      }
      onAdd({ kind: "URL", title: u, url: u });
      setUrl("");
      return;
    }
    if (!question.trim() || !answer.trim()) {
      setErr(t("agents.knFaqRequired"));
      return;
    }
    onAdd({ kind: "FAQ", title: question.trim(), question: question.trim(), answer: answer.trim() });
    setQuestion("");
    setAnswer("");
  };

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h3 className="text-sm font-semibold">{t("agents.knTitle")}</h3>
        <p className="mt-0.5 text-xs text-muted-foreground">{t("agents.knNote")}</p>
      </div>

      <Tabs value={tab} onValueChange={(v) => { setTab(v); setErr(null); }}>
        <TabsList className="w-full">
          <TabsTrigger value="text" className="flex-1 gap-1.5">
            {t("agents.knTabText")}
            {countText > 0 ? <Badge variant="secondary" className="tabular-nums">{fmtNumber(countText, lang)}</Badge> : null}
          </TabsTrigger>
          <TabsTrigger value="url" className="flex-1 gap-1.5">
            {t("agents.knTabUrl")}
            {countUrl > 0 ? <Badge variant="secondary" className="tabular-nums">{fmtNumber(countUrl, lang)}</Badge> : null}
          </TabsTrigger>
          <TabsTrigger value="faq" className="flex-1 gap-1.5">
            {t("agents.knTabFaq")}
            {countFaq > 0 ? <Badge variant="secondary" className="tabular-nums">{fmtNumber(countFaq, lang)}</Badge> : null}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="text" className="pt-3">
          {/* Form so Enter adds the source — the plain button ignored it.
              Field grammar (ISSUE-076/D24); the tab-level `err` stays a
              form-level destructive Alert below the Tabs — the knowledge
              step has no per-field error state. */}
          <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); add(); }}>
            <Field>
              <FieldLabel htmlFor="wz-kn-title">{t("agents.knTextTitle")}</FieldLabel>
              <Input id="wz-kn-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t("agents.knTextTitlePh")} aria-describedby={err ? "wz-kn-error" : undefined} />
            </Field>
            <Field>
              <FieldLabel htmlFor="wz-kn-text">{t("agents.knTextContent")}</FieldLabel>
              <Textarea id="wz-kn-text" rows={5} value={text} onChange={(e) => setText(e.target.value)} placeholder={t("agents.knTextContentPh")} className="scroll-slim" aria-describedby={err ? "wz-kn-error" : undefined} />
            </Field>
            <Button type="submit" size="sm">
              {t("common.add")}
            </Button>
          </form>
        </TabsContent>

        <TabsContent value="url" className="pt-3">
          <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); add(); }}>
            <Field>
              <FieldLabel htmlFor="wz-kn-url">{t("agents.knUrlLabel")}</FieldLabel>
              <Input id="wz-kn-url" dir="ltr" value={url} onChange={(e) => setUrl(e.target.value)} placeholder={t("agents.knUrlPh")} aria-describedby={err ? "wz-kn-error" : undefined} />
            </Field>
            <Button type="submit" size="sm">
              {t("common.add")}
            </Button>
          </form>
        </TabsContent>

        <TabsContent value="faq" className="pt-3">
          <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); add(); }}>
            <Field>
              <FieldLabel htmlFor="wz-kn-q">{t("agents.knFaqQ")}</FieldLabel>
              <Input id="wz-kn-q" value={question} onChange={(e) => setQuestion(e.target.value)} placeholder={t("agents.knFaqQPh")} aria-describedby={err ? "wz-kn-error" : undefined} />
            </Field>
            <Field>
              <FieldLabel htmlFor="wz-kn-a">{t("agents.knFaqA")}</FieldLabel>
              <Textarea id="wz-kn-a" rows={3} value={answer} onChange={(e) => setAnswer(e.target.value)} placeholder={t("agents.knFaqAPh")} className="scroll-slim" aria-describedby={err ? "wz-kn-error" : undefined} />
            </Field>
            <Button type="submit" size="sm">
              {t("common.add")}
            </Button>
          </form>
        </TabsContent>
      </Tabs>

      {err ? (
        <Alert variant="destructive" id="wz-kn-error" role="alert" className="py-2.5">
          <CircleAlert aria-hidden />
          <AlertDescription className="text-xs">{err}</AlertDescription>
        </Alert>
      ) : null}

      <div>
        <div className="mb-1.5 text-xs font-semibold text-muted-foreground tabular-nums">{t("agents.knPending", { count: fmtNumber(pending.length, lang) })}</div>
        {pending.length === 0 ? (
          <EmptyState compact icon={BookOpen} title={t("agents.knPendingEmpty")} />
        ) : (
          <ul className="scroll-slim flex max-h-40 flex-col gap-1.5 overflow-y-auto pe-1">
            {pending.map((s) => (
              <li key={s.key} className="flex items-center gap-2 rounded-lg border bg-muted/30 px-2.5 py-1.5">
                <span className="text-primary" aria-hidden>
                  {s.kind === "URL" ? <LinkIcon className="size-3.5" /> : s.kind === "FAQ" ? <MessageSquareQuote className="size-3.5" /> : <FileType2 className="size-3.5" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-xs font-medium">{s.title}</span>
                  <span className="text-3xs text-muted-foreground">{t(`agents.type${s.kind}`)}</span>
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-11 text-muted-foreground hover:text-destructive sm:size-9"
                  onClick={() => onRemove(s.key)}
                  aria-label={t("common.remove")}
                >
                  <X className="size-3.5" aria-hidden />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
