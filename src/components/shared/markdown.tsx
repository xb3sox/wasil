"use client";

// Shared markdown renderer for chat surfaces (Chatbase parity).
// GFM subset: paragraphs, strong/em, links, inline + fenced code, ul/ol,
// h1–h4 (demoted to chat scale), blockquote, hr and tables. Styling is done
// entirely with wrapper classes — no @tailwindcss/typography dependency.
// Content is user/agent-generated text: it is never translated, only styled.

import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { cn } from "@/lib/utils";

/** Chat links always open in a new tab so the conversation stays on screen. */
const components: Components = {
  a: ({ children, href }) => (
    <a href={href} target="_blank" rel="noreferrer">
      {children}
    </a>
  ),
};

export function Markdown({ content, onDark = false }: { content: string; onDark?: boolean }) {
  return (
    <div
      className={cn(
        // Vertical rhythm between blocks; text color inherits the bubble.
        "space-y-2 break-words text-inherit",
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
