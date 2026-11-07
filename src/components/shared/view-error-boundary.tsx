"use client";
import * as React from "react";
import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * Per-view render-crash boundary (ISSUE-037) — the product lives behind `/` as
 * query-mirrored SPA views mounted by `app-shell.tsx` (D2); without this, a
 * crash inside any single view unmounts the ENTIRE shell behind the root
 * `src/app/error.tsx`. This class boundary wraps ONLY the mounted-view switch:
 * the shell chrome (sidebar, org switcher, lang toggle) stays fully
 * interactive and navigation resets the boundary via its `key`.
 *
 * Class components are the only reliable error-boundary mechanism — do not
 * attempt a hook-based shim. Language is read SYNCHRONOUSLY from
 * `document.cookie` (`wasil_lang`, falling back to `document.dir`) — no hooks,
 * no context: the boundary must work even when the I18n provider crashed.
 * Copy is inline bilingual (same pattern as `src/app/error.tsx`).
 *
 * Scope: render throws only. Query failures are handled inline by the views'
 * ErrRetry pattern and must keep reaching it; network/SSE disconnects are
 * already safe (chat-engine). Route-level boundaries remain the last resort.
 */

type Lang = "ar" | "en";

function readLangSync(): Lang {
  const m = document.cookie.match(/(?:^|;\s*)wasil_lang=(ar|en)(?:;|$)/);
  if (m) return m[1] as Lang;
  return document.documentElement.dir === "ltr" ? "en" : "ar";
}

const COPY = {
  ar: {
    title: "حدث خطأ في هذه الشاشة",
    desc: "توقف عرض هذا القسم بسبب خطأ غير متوقع — أعد المحاولة أو انتقل إلى قسم آخر، وبقية التطبيق تعمل بشكل طبيعي.",
    retry: "إعادة المحاولة",
    reload: "إعادة تحميل الصفحة",
  },
  en: {
    title: "This view hit an error",
    desc: "This section stopped rendering due to an unexpected error — retry or navigate elsewhere; the rest of the app keeps working.",
    retry: "Retry",
    reload: "Reload page",
  },
} as const;

interface Props {
  children: React.ReactNode;
  /** View name for the crash log digest (no PII). */
  view: string;
}

interface State {
  hasError: boolean;
}

export class ViewErrorBoundary extends React.Component<Props, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(error: unknown, _info: React.ErrorInfo): void {
    // One entry per crash: view name + message digest (no PII, no stack).
    const message =
      error instanceof Error ? error.message.slice(0, 200) : String(error).slice(0, 200);
    console.error(`[view-crash] view=${this.props.view} message=${message}`);
    // Optional error tracking — inert unless NEXT_PUBLIC_SENTRY_DSN is set
    // (lazy-capture pattern of src/app/error.tsx; real infra is ISSUE-019).
    if (!process.env.NEXT_PUBLIC_SENTRY_DSN) return;
    import("@sentry/nextjs")
      .then((Sentry) => Sentry.captureException(error))
      .catch(() => {});
  }

  private retry = () => this.setState({ hasError: false });

  render(): React.ReactNode {
    if (!this.state.hasError) return this.props.children;
    const c = COPY[readLangSync()];
    return (
      <div
        role="alert"
        className="flex min-h-[40vh] flex-col items-center justify-center gap-3 rounded-lg border border-border bg-card px-4 py-10 text-center"
      >
        <span className="mb-1 flex size-12 items-center justify-center rounded-2xl bg-destructive/10 text-destructive">
          <AlertTriangle className="size-6" aria-hidden />
        </span>
        <h2 className="text-lg font-bold">{c.title}</h2>
        <p className="max-w-sm text-sm text-muted-foreground">{c.desc}</p>
        <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
          <Button onClick={this.retry}>{c.retry}</Button>
          <Button variant="outline" onClick={() => window.location.reload()}>
            {c.reload}
          </Button>
        </div>
      </div>
    );
  }
}
