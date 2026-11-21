"use client";

// Shared markdown renderer for chat surfaces (Chatbase parity).
// GFM subset: paragraphs, strong/em, links, inline + fenced code, ul/ol,
// h1–h4 (demoted to chat scale), blockquote, hr and tables. Styling is done
// entirely with wrapper classes — no @tailwindcss/typography dependency.
// Content is user/agent-generated text: it is never translated, only styled.
//
// WAVE-D: fenced code blocks gained a copy affordance. The label comes from
// the `copyCodeLabel` prop when the caller has a dict at hand (dashboard
// surfaces pass common.copyCode; the share page passes sharepage.copyCode).
// Without a provider — the share page deliberately mounts no I18nProvider —
// the button tracks <html lang> (kept in sync by both surfaces) and falls
// back to the canonical bilingual copy.

import * as React from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { Check, Copy } from "lucide-react";
import { cn } from "@/lib/utils";

/** Chat links always open in a new tab so the conversation stays on screen. */
const linkComponents = {
  a: ({ children, href }) => (
    <a href={href} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  ),
} satisfies Components;

/**
 * Copy-code label without an I18nProvider: caller-provided label wins;
 * otherwise follow <html lang> reactively (MutationObserver) so a language
 * toggle updates already-rendered blocks too. SSR/hydration-safe: the
 * initial render always paints the Arabic copy (matches the server).
 */
function useCopyCodeLabel(copyCodeLabel?: string): string {
  const [label, setLabel] = React.useState("نسخ الكود");
  const callerLabel = copyCodeLabel;
  React.useEffect(() => {
    if (callerLabel) return;
    const el = document.documentElement;
    const apply = () => setLabel(el.lang === "en" ? "Copy code" : "نسخ الكود");
    apply();
    const obs = new MutationObserver(apply);
    obs.observe(el, { attributes: true, attributeFilter: ["lang"] });
    return () => obs.disconnect();
  }, [callerLabel]);
  return callerLabel ?? label;
}

function CopyCodeButton({ label }: { label: string }) {
  const [copied, setCopied] = React.useState(false);
  const timerRef = React.useRef<number | null>(null);
  React.useEffect(
    () => () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    },
    [],
  );
  const handleCopy = (e: React.MouseEvent<HTMLButtonElement>) => {
    // The button's wrapper div holds exactly one <pre> (rendered below it).
    const pre = e.currentTarget.parentElement?.querySelector("pre");
    const text = pre?.textContent ?? "";
    if (!text) return;
    try {
      void navigator.clipboard.writeText(text);
      setCopied(true);
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard unavailable — copy stays best-effort */
    }
  };
  return (
    <button
      type="button"
      onClick={handleCopy}
      aria-label={label}
      title={label}
      className="absolute end-1 top-1 flex size-11 items-center justify-center rounded-lg border bg-card text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:size-7"
    >
      {copied ? <Check className="size-3.5" aria-hidden /> : <Copy className="size-3.5" aria-hidden />}
      <span className="sr-only">{label}</span>
    </button>
  );
}

export function Markdown({
  content,
  onDark = false,
  copyCodeLabel,
}: {
  content: string;
  onDark?: boolean;
  /** Localized label for the fenced-code copy button (optional; falls back
   *  to <html lang> tracking when no I18nProvider exists on the surface). */
  copyCodeLabel?: string;
}) {
  const label = useCopyCodeLabel(copyCodeLabel);
  const components: Components = {
    ...linkComponents,
    // Fenced code → relative wrapper + absolute copy chip. Only `children`
    // is forwarded — react-markdown's extra props (node) stay off the DOM.
    pre: ({ children }) => (
      <div className="relative">
        <pre>{children}</pre>
        <CopyCodeButton label={label} />
      </div>
    ),
  };
  return (
    <div
      className={cn(
        // Vertical rhythm between blocks; text color inherits the bubble.
        // Flex gap (ISSUE-045 law: gap-*, never space-y-*).
        "flex flex-col gap-2 break-words text-inherit",
        "[&_a]:underline [&_a]:underline-offset-2",
        // Headings demoted to chat scale — never larger than body+2.
        "[&_h1]:text-base [&_h1]:font-bold [&_h2]:text-base [&_h2]:font-bold",
        "[&_h3]:text-sm [&_h3]:font-semibold [&_h4]:text-sm [&_h4]:font-semibold",
        // Lists: keep markers, pad with logical (ps-) so RTL mirrors correctly.
        "[&_ul]:list-disc [&_ul]:ps-5 [&_ol]:list-decimal [&_ol]:ps-5 [&_li]:my-0.5",
        // Blockquote + hr tint from the current text color — works on both bgs.
        "[&_blockquote]:border-s-2 [&_blockquote]:border-current/30 [&_blockquote]:ps-3 [&_blockquote]:italic",
        "[&_hr]:border-current/20",
        // Tables: compact, bordered, start-aligned cells.
        "[&_table]:w-full [&_table]:border-collapse [&_table]:text-xs",
        "[&_th]:border [&_th]:border-current/20 [&_th]:px-2 [&_th]:py-1 [&_th]:text-start [&_th]:font-semibold",
        "[&_td]:border [&_td]:border-current/20 [&_td]:px-2 [&_td]:py-1",
        // Code is monospace everywhere; fenced blocks scroll horizontally.
        // Inline code (:not(pre)>code) gets the chip look; code inside <pre>
        // is reset so only the pre's own surface shows.
        "[&_code]:font-mono",
        "[&_pre]:overflow-x-auto [&_pre]:rounded-lg [&_pre]:p-2 [&_pre]:text-xs [&_pre]:leading-relaxed",
        "[&_pre_code]:rounded-none [&_pre_code]:bg-transparent [&_pre_code]:p-0 [&_pre_code]:text-current",
        // Copy chip breathing room: the pre keeps its padding under the chip.
        "[&_pre]:pe-8",
        onDark
          ? // Filled assistant bubble (bg-primary): translucent surfaces.
            "[&_a]:text-current [&_:not(pre)>code]:rounded [&_:not(pre)>code]:bg-white/15 [&_:not(pre)>code]:px-1 [&_:not(pre)>code]:text-current [&_pre]:bg-white/10"
          : // Light surfaces: semantic tokens only.
            "[&_a]:text-primary [&_a]:font-medium [&_:not(pre)>code]:rounded [&_:not(pre)>code]:bg-muted [&_:not(pre)>code]:px-1 [&_pre]:bg-muted",
      )}
    >
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
        {content}
      </ReactMarkdown>
    </div>
  );
}
